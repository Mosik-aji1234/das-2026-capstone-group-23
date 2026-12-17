import {
  cancelBooking,
  createBooking,
  getEvent,
  joinWaitlist,
  listMyBookings,
  pay,
} from "../api.js";
import { confirmAction, el, formatEventDate, formatMoney } from "../ui.js";
import { renderAccountNavigation } from "../navigation.js";
import { renderQrCode } from "../qr.js";

const eventContent = document.querySelector("#event-content");
const errorNotice = document.querySelector("#event-error");
const eventId = new URLSearchParams(window.location.search).get("id");
const MAX_PAYMENT_ATTEMPTS = 3;
let currentEvent;
let activeBooking;
let countdownTimer;
let holdActive = false;
let paymentComplete = false;
let paymentAttempts = 0;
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
  const resumeCheckout = el("button", {
    className: "button button-secondary checkout-resume",
    id: "resume-checkout",
    type: "button",
    hidden: true,
  }, "Resume checkout");
  resumeCheckout.addEventListener("click", () => checkoutPanel.showModal());
  renderTiers(event, tierList);
  eventContent.replaceChildren(
    eventHero,
    el("h2", { className: "ticket-heading" }, "Choose your tickets"),
    tierList,
    resumeCheckout,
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
    pattern: "(4242|4000)",
    placeholder: "4242",
    title: "Enter 4242 to approve or 4000 to simulate a decline.",
  });
  const paymentMessage = el("p", {
    id: "payment-message",
    className: "payment-message",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  });
  const paymentResult = el("section", {
    className: "payment-result",
    id: "payment-result",
    role: "status",
    "aria-live": "polite",
    hidden: true,
  }, [
    el("span", { className: "payment-result-icon", id: "payment-result-icon", "aria-hidden": "true" }, "✓"),
    el("p", { id: "payment-result-copy" }),
  ]);
  const qrStatus = el("p", {
    className: "qr-generation-status",
    id: "qr-generation-status",
    hidden: true,
  }, [
    el("span", { className: "qr-generating-icon", "aria-hidden": "true" }),
    "Your QR code is being generated. It will appear here in about 5 seconds.",
  ]);
  const qrCanvas = el("canvas", { className: "ticket-qr" });
  const qrCodeText = el("code", { className: "ticket-code", id: "checkout-ticket-code" });
  const qrPanel = el("div", {
    className: "ticket-qr-panel checkout-ticket-qr",
    id: "checkout-ticket-qr",
    hidden: true,
  }, [
    el("span", {}, "Show this QR code at the event entrance."),
    qrCanvas,
    el("span", {}, "Ticket code"),
    qrCodeText,
  ]);
  const ticketListLink = el("a", {
    id: "ticket-list-link",
    className: "ticket-list-link",
    href: "/tickets.html#ticket-list",
    hidden: true,
  }, "View your tickets");
  const closeButton = el("button", {
    className: "button button-text checkout-close",
    type: "button",
  }, "Back to event");
  const paymentForm = el("form", { className: "checkout-form", id: "payment-form" }, [
    el("div", { className: "field" }, [
      el("label", { htmlFor: "mock-card-code" }, "Mock card code"),
      cardCode,
    ]),
    el("button", { className: "button button-primary", type: "submit" }, "Pay with mock card"),
    el("p", { className: "checkout-help" }, "Use 4242 to approve or 4000 to simulate a decline. Do not enter real card details."),
  ]);
  const panel = el("dialog", {
    className: "checkout-panel checkout-dialog",
    id: "checkout-panel",
    "aria-labelledby": "checkout-title",
    "aria-describedby": "checkout-intro",
    hidden: true,
  }, [
    el("div", { className: "checkout-dialog-header" }, [
      el("div", {}, [
        el("h2", { id: "checkout-title" }, "Your tickets are on hold"),
        el("p", { id: "checkout-intro" }, "Complete the mock checkout before your hold expires."),
      ]),
      closeButton,
    ]),
    el("div", { className: "checkout-summary", id: "checkout-summary" }),
    el("p", { className: "countdown", id: "checkout-countdown", "aria-live": "polite" }),
    paymentForm,
    paymentResult,
    qrStatus,
    qrPanel,
    ticketListLink,
    paymentMessage,
    el("p", { className: "expired-message", id: "expired-message", role: "status", hidden: true }, "Your ticket hold expired. Choose tickets again to start a new checkout."),
  ]);

  closeButton.addEventListener("click", () => panel.close());
  panel.addEventListener("close", () => {
    const resumeButton = document.querySelector("#resume-checkout");
    if (resumeButton) resumeButton.hidden = !holdActive;
  });

  paymentForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!activeBooking || !holdActive) return;
    const submitButton = paymentForm.querySelector("button[type='submit']");
    submitButton.disabled = true;
    showPaymentMessage(paymentMessage, "", "");
    paymentAttempts += 1;
    try {
      await pay(activeBooking.reference, { cardCode: cardCode.value });
      paymentComplete = true;
      holdActive = false;
      window.clearInterval(countdownTimer);
      paymentForm.hidden = true;
      document.querySelector("#checkout-countdown").textContent = "Payment complete";
      closeButton.textContent = "Done";
      showCheckoutResult("success", "Payment successful. Your booking is confirmed.");
      qrStatus.hidden = false;
      ticketListLink.hidden = false;
      window.setTimeout(async () => {
        try {
          const { bookings } = await listMyBookings();
          const paidBooking = bookings.find((booking) => booking.reference === activeBooking.reference);
          if (!paidBooking?.ticketCode) throw new Error("The ticket QR code is not available yet.");
          renderQrCode(qrCanvas, paidBooking.ticketCode);
          qrCodeText.textContent = paidBooking.ticketCode;
          qrPanel.hidden = false;
          qrStatus.hidden = true;
        } catch {
          qrStatus.textContent = "Your payment succeeded. Open My Tickets to view the ticket QR code.";
          qrStatus.classList.add("error");
        }
      }, 5000);
      renderTiers(currentEvent, document.querySelector(".tier-list"));
    } catch (error) {
      const errorMessage = error?.error?.message ?? "Payment failed. Please try again.";
      if (paymentAttempts >= MAX_PAYMENT_ATTEMPTS) {
        paymentForm.hidden = true;
        const resultKind = error?.error?.code === "PAYMENT_DECLINED" ? "declined" : "failed";
        const resultMessage = resultKind === "declined"
          ? "Payment declined after three attempts. Your ticket hold remains active until the timer ends."
          : "Payment could not be completed after three attempts. Your ticket hold remains active until the timer ends.";
        showCheckoutResult(resultKind, resultMessage);
        showPaymentMessage(paymentMessage, errorMessage, "error");
      } else {
        showPaymentMessage(paymentMessage,
          errorMessage + " Attempt " + paymentAttempts + " of " + MAX_PAYMENT_ATTEMPTS + ".", "error");
      }
    } finally {
      if (!paymentComplete && paymentAttempts < MAX_PAYMENT_ATTEMPTS) submitButton.disabled = false;
    }
  });

  return panel;
}

// Show an animated checkout result without replacing the live hold countdown.
function showCheckoutResult(kind, message) {
  const result = document.querySelector("#payment-result");
  const icon = document.querySelector("#payment-result-icon");
  const copy = document.querySelector("#payment-result-copy");
  icon.className = "payment-result-icon";
  icon.textContent = kind === "success" ? "✓" : "×";
  void icon.offsetWidth;
  result.className = "payment-result payment-result-" + kind;
  copy.textContent = message;
  result.hidden = false;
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
        try {
          const confirmed = await confirmAction({
            title: "Join the waitlist?",
            message: "Join the waitlist for " + event.title + " - " + tier.name + "?",
            confirmLabel: "Join waitlist",
            cancelLabel: "Not now",
          });
          if (!confirmed) return;
          waitlistButton.disabled = true;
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
        paymentAttempts = activeBooking.paymentAttempts ?? 0;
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
        const message = error?.error?.message ?? error?.message ?? "We could not reserve those tickets. Please try again.";
        button.disabled = false;
        errorNotice.textContent = message;
        errorNotice.hidden = false;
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
  document.querySelector("#payment-result").hidden = true;
  const qrStatus = document.querySelector("#qr-generation-status");
  qrStatus.hidden = true;
  qrStatus.className = "qr-generation-status";
  qrStatus.replaceChildren(
    el("span", { className: "qr-generating-icon", "aria-hidden": "true" }),
    "Your QR code is being generated. It will appear here in about 5 seconds.",
  );
  document.querySelector("#checkout-ticket-qr").hidden = true;
  document.querySelector("#ticket-list-link").hidden = true;
  paymentAttempts = booking.paymentAttempts ?? 0;
  const closeButton = panel.querySelector(".checkout-close");
  closeButton.textContent = "Back to event";
  showPaymentMessage(paymentMessage, "", "");
  const tier = currentEvent.tiers.find((item) => item.id === booking.tierId);
  summary.replaceChildren(
    el("span", {}, booking.quantity + (booking.quantity === 1 ? " ticket" : " tickets")),
    el("span", {}, tier.name),
    el("strong", {}, "Total " + formatMoney(booking.totalKobo)),
    el("span", {}, "Reference " + booking.reference),
  );
  panel.hidden = false;
  panel.showModal();
  document.querySelector("#resume-checkout").hidden = true;

  const updateCountdown = async () => {
    const secondsLeft = Math.max(0, Math.ceil((booking.expiresAt - Date.now()) / 1000));
    if (secondsLeft === 0) {
      window.clearInterval(countdownTimer);
      holdActive = false;
      paymentForm.hidden = true;
      closeButton.textContent = "Done";
      countdown.textContent = "Hold expired";
      showCheckoutResult("expired", "Your ticket hold expired. Returning to the event page…");
      try {
        await cancelBooking(booking.reference);
      } catch (error) {
        showPaymentMessage(paymentMessage, error?.error?.message ?? "The expired hold could not be cancelled.", "error");
      }
      try {
        const refreshed = await getEvent(currentEvent.id);
        currentEvent = refreshed.event;
        renderTiers(currentEvent);
      } catch (error) {
        showPaymentMessage(paymentMessage, error?.error?.message ?? "Event availability could not be refreshed.", "error");
      }
      window.setTimeout(() => {
        if (panel.open) panel.close();
      }, 3500);
      return;
    }
    const minutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
    const seconds = String(secondsLeft % 60).padStart(2, "0");
    const urgency = secondsLeft > 300 ? "green" : secondsLeft > 180 ? "orange" : "red";
    countdown.replaceChildren(
      el("span", { className: "countdown-label" }, "Seats held for "),
      el("span", { className: "countdown-value countdown-" + urgency }, minutes + ":" + seconds),
    );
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
