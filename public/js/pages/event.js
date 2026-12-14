import { cancelBooking, createBooking, getEvent, joinWaitlist, pay } from "../api.js";
import { el, formatEventDate, formatMoney } from "../ui.js";
import { renderAccountNavigation } from "../navigation.js";

const eventContent = document.querySelector("#event-content");
const errorNotice = document.querySelector("#event-error");
const eventId = new URLSearchParams(window.location.search).get("id");
let currentEvent;
let activeBooking;
let countdownTimer;
let holdActive = false;
let paymentComplete = false;
renderAccountNavigation(document.querySelector("#account-nav"));

// Show the event details, ticket tiers, and an initially hidden checkout panel.
function renderEvent(event) {
  currentEvent = event;
  const expired = event.status === "expired";
  const eventHero = el("section", { className: "event-detail-hero" }, [
    el("div", { className: "event-detail-copy" }, [
      el("p", { className: "eyebrow" }, [event.kind, event.city].filter(Boolean).join(" · ")),
      el("h1", {}, event.title),
      el("p", {}, formatEventDate(event.date) + " · " + event.venue),
      ...(expired ? [el("p", { className: "expired-message" }, "Expired - booking is closed")] : []),
    ]),
    el("div", { className: "event-detail-art", "aria-hidden": "true" },
      el("span", {}, event.city.slice(0, 1).toLocaleUpperCase())),
  ]);
  const tierList = el("div", { className: "tier-list" });
  const checkoutPanel = makeCheckoutPanel();
  renderTiers(event, tierList);
  eventContent.replaceChildren(
    eventHero,
    el("h2", { className: "ticket-heading" }, "Choose your tickets"),
    tierList,
    checkoutPanel,
  );
}

// Build a labelled payment form and live checkout status area.
function makeCheckoutPanel() {
  const cardCode = el("input", {
    id: "mock-card-code",
    name: "cardCode",
    type: "text",
    inputMode: "numeric",
    autoComplete: "off",
    required: true,
    minLength: 4,
    maxLength: 4,
    pattern: "[0-9]{4}",
    placeholder: "4242",
  });
  const paymentMessage = el("p", {
    id: "payment-message",
    className: "payment-message",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });
  const paymentForm = el("form", { className: "checkout-form", id: "payment-form" }, [
    el("div", { className: "field" }, [
      el("label", { htmlFor: "mock-card-code" }, "Mock card code"),
      cardCode,
    ]),
    el("button", { className: "button button-primary", type: "submit" }, "Pay with mock card"),
    el("p", { className: "checkout-help" }, "Use 4242 to approve or 4000 to simulate a decline. Do not enter real card details."),
  ]);
  const panel = el("section", {
    className: "checkout-panel",
    id: "checkout-panel",
    "aria-labelledby": "checkout-title",
    hidden: true,
  }, [
    el("h2", { id: "checkout-title" }, "Your tickets are on hold"),
    el("p", {}, "Complete the mock checkout before your hold expires."),
    el("div", { className: "checkout-summary", id: "checkout-summary" }),
    el("p", { className: "countdown", id: "checkout-countdown", "aria-live": "polite" }),
    paymentForm,
    paymentMessage,
    el("p", { className: "expired-message", id: "expired-message", role: "status", hidden: true }, "Your ticket hold expired. Choose tickets again to start a new checkout."),
  ]);

  paymentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeBooking || !holdActive) return;
    const submitButton = paymentForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    showPaymentMessage(paymentMessage, "", "");
    try {
      await pay(activeBooking.reference, { cardCode: cardCode.value });
      paymentComplete = true;
      holdActive = false;
      window.clearInterval(countdownTimer);
      paymentForm.hidden = true;
      document.querySelector("#checkout-countdown").textContent = "Payment complete";
      showPaymentMessage(paymentMessage, "Payment successful. Your booking is confirmed.", "success");
      renderTiers(currentEvent, document.querySelector(".tier-list"));
    } catch (error) {
      showPaymentMessage(paymentMessage, error?.error?.message ?? "Payment failed. Please try again.", "error");
    } finally {
      if (!paymentComplete) submitButton.disabled = false;
    }
  });

  return panel;
}

// Set the polite payment status without interpreting text as markup.
function showPaymentMessage(node, message, kind) {
  node.textContent = message;
  node.className = "payment-message" + (kind ? " " + kind : "");
  node.hidden = message === "";
}

// Build tier cards and disable the quantity form when a tier is sold out.
function renderTiers(event, container = document.querySelector(".tier-list")) {
  if (!container) return;
  const expired = event.status === "expired";
  const cards = event.tiers.map((tier, index) => {
    const soldOut = tier.available <= 0;
    const quantityId = "ticket-quantity-" + index;
    const quantity = el("input", {
      id: quantityId,
      name: "quantity",
      type: "number",
      min: 1,
      max: Math.min(10, tier.available),
      value: 1,
      required: true,
      disabled: expired || soldOut || holdActive || paymentComplete,
    });
    const chooseButton = el("button", {
      className: "button button-primary",
      type: "submit",
      disabled: expired || soldOut || holdActive || paymentComplete,
    }, expired ? "Event expired" : soldOut ? "Sold out" : "Continue to checkout");
    const waitlistButton = el("button", {
      className: "button button-secondary",
      type: "button",
      disabled: expired,
    }, "Join waitlist");
    const bookingForm = el("form", { className: "tier-bottom" }, [
      soldOut
        ? waitlistButton
        : el("div", { className: "tier-quantity" }, [
          el("label", { htmlFor: quantityId }, "Tickets (max " + Math.min(10, tier.available) + ")"),
          quantity,
        ]),
      chooseButton,
    ]);
    if (soldOut) {
      waitlistButton.addEventListener("click", async () => {
        waitlistButton.disabled = true;
        try {
          await joinWaitlist({ eventId: event.id, tierId: tier.id });
          waitlistButton.textContent = "Joined waitlist";
          waitlistButton.setAttribute("aria-label", "You have joined the waitlist");
        } catch (error) {
          if (error?.error?.code === "UNAUTHENTICATED") {
            const next = window.location.pathname + window.location.search;
            window.location.href = "/login.html?next=" + encodeURIComponent(next);
            return;
          }
          waitlistButton.disabled = false;
          waitlistButton.textContent = error?.error?.message ?? "Could not join waitlist";
        }
      });
    }
    bookingForm.addEventListener("submit", async (submitEvent) => {
      submitEvent.preventDefault();
      bookingForm.nextElementSibling?.remove();
      const button = bookingForm.querySelector("button[type='submit']");
      button.disabled = true;
      try {
        const result = await createBooking({
          eventId: event.id,
          tierId: tier.id,
          quantity: Number(quantity.value),
        });
        activeBooking = { ...result.booking, expiresAt: Date.now() + 10 * 60 * 1000 };
        holdActive = true;
        const refreshed = await getEvent(event.id);
        currentEvent = refreshed.event;
        renderTiers(currentEvent, container);
        showCheckout(activeBooking);
      } catch (error) {
        if (error?.error?.code === "UNAUTHENTICATED") {
          const next = window.location.pathname + window.location.search;
          window.location.href = "/login.html?next=" + encodeURIComponent(next);
          return;
        }
        const message = error?.error?.message ?? "We could not reserve those tickets. Please try again.";
        button.disabled = false;
        const notice = el("p", { className: "payment-message error", role: "alert" }, message);
        bookingForm.after(notice);
      }
    });

    return el("article", { className: "tier-card" }, [
      el("div", { className: "tier-card-header" }, [
        el("h3", {}, tier.name),
        el("span", { className: "tier-price" }, formatMoney(tier.priceKobo)),
      ]),
      el("p", { className: "tier-description" }, soldOut ? "This ticket type is no longer available." : tier.available + " tickets available"),
      bookingForm,
    ]);
  });
  container.replaceChildren(...cards);
}

// Reveal checkout, show the booking summary, and start its ten-minute timer.
function showCheckout(booking) {
  const panel = document.querySelector("#checkout-panel");
  const summary = document.querySelector("#checkout-summary");
  const countdown = document.querySelector("#checkout-countdown");
  const paymentForm = document.querySelector("#payment-form");
  const paymentMessage = document.querySelector("#payment-message");
  document.querySelector("#expired-message").hidden = true;
  paymentForm.hidden = false;
  paymentForm.reset();
  showPaymentMessage(paymentMessage, "", "");
  const tier = currentEvent.tiers.find((item) => item.id === booking.tierId);
  summary.replaceChildren(
    el("span", {}, booking.quantity + (booking.quantity === 1 ? " ticket" : " tickets")),
    el("span", {}, tier.name),
    el("strong", {}, "Total " + formatMoney(booking.totalKobo)),
    el("span", {}, "Reference " + booking.reference),
  );
  panel.hidden = false;
  panel.scrollIntoView({ behavior: "smooth", block: "nearest" });

  const updateCountdown = async () => {
    const secondsLeft = Math.max(0, Math.ceil((booking.expiresAt - Date.now()) / 1000));
    if (secondsLeft === 0) {
      window.clearInterval(countdownTimer);
      await cancelBooking(booking.reference);
      holdActive = false;
      paymentForm.hidden = true;
      countdown.textContent = "Hold expired";
      document.querySelector("#expired-message").hidden = false;
      const refreshed = await getEvent(currentEvent.id);
      currentEvent = refreshed.event;
      renderTiers(currentEvent);
      return;
    }
    const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
    const seconds = String(secondsLeft % 60).padStart(2, "0");
    countdown.textContent = "Seats held for " + minutes + ":" + seconds;
  };
  window.clearInterval(countdownTimer);
  updateCountdown();
  countdownTimer = window.setInterval(updateCountdown, 1000);
}

// Load the event named in the page URL and show a useful missing-event message.
async function loadEvent() {
  if (!eventId) {
    errorNotice.textContent = "Choose an event from the discovery page first.";
    errorNotice.hidden = false;
    eventContent.setAttribute("aria-busy", "false");
    return;
  }
  try {
    const result = await getEvent(eventId);
    renderEvent(result.event);
  } catch (error) {
    errorNotice.textContent = error?.error?.message ?? "This event could not be loaded.";
    errorNotice.hidden = false;
  } finally {
    eventContent.setAttribute("aria-busy", "false");
  }
}

await loadEvent();
