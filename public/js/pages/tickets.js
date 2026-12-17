import {
  acceptWaitlistOffer,
  cancelBooking,
  getCurrentUser,
  listMyBookings,
  listWaitlistOffers,
  pay,
  previewRefund,
} from "../api.js";
import { renderAccountNavigation } from "../navigation.js";
import { getSessionUser } from "../session.js";
import { confirmAction, el, formatDateTime, formatEventDate, formatMoney } from "../ui.js";
import { renderQrCode } from "../qr.js";

const statusNode = document.querySelector("#tickets-status");
const ticketList = document.querySelector("#ticket-list");
const offerList = document.querySelector("#offer-list");
const offerStatus = document.querySelector("#offers-status");
renderAccountNavigation(document.querySelector("#account-nav"));

// Show a clear message when the booking list is loading, empty, or unavailable.
function showStatus(message, kind = "") {
  statusNode.textContent = message;
  statusNode.className = "loading-message" + (kind ? " " + kind : "");
  statusNode.hidden = message === "";
}

// Load and display bookings returned for the currently signed-in attendee.
async function loadTickets() {
  const savedUser = getSessionUser();
  if (!savedUser) {
    window.location.href = "/login.html?next=/tickets.html";
    return;
  }
  try {
    const { user } = await getCurrentUser();
    if (user.role !== "attendee") {
      showStatus("This page is for attendee accounts. Sign in with an attendee account to view tickets.", "error");
      ticketList.replaceChildren();
      return;
    }
    ticketList.setAttribute("aria-busy", "true");
    showStatus("Loading your bookings…", "loading");
    const { bookings } = await listMyBookings();
    ticketList.replaceChildren(...bookings.map(renderBooking));
    showStatus(bookings.length ? "Your bookings are up to date." : "You do not have any bookings yet.");
    await loadOffers();
  } catch (error) {
    const code = error?.error?.code;
    if (code === "UNAUTHENTICATED") {
      window.location.href = "/login.html?next=/tickets.html";
      return;
    }
    showStatus(error?.error?.message ?? "Your bookings could not be loaded.", "error");
  } finally {
    ticketList.setAttribute("aria-busy", "false");
  }
}

// Load current waitlist offers and show their remaining acceptance time.
async function loadOffers() {
  try {
    const { offers } = await listWaitlistOffers();
    offerList.replaceChildren(...offers.map(renderOffer));
    offerStatus.textContent = offers.length ? "Accept an offer before its timer ends." : "You have no active waitlist offers.";
    for (const offer of offers) startOfferCountdown(offer);
  } catch (error) {
    offerStatus.textContent = error?.error?.message ?? "Waitlist offers could not be loaded.";
    offerStatus.className = "loading-message error";
  }
}

// Build one private booking card and preview the refund before confirming cancellation.
function renderBooking(booking) {
  const details = el("div", { className: "booking-details" }, [
    el("p", { className: "eyebrow" }, booking.reference),
    el("h3", {}, booking.eventTitle),
    el("p", {}, booking.tierName + " · " + booking.quantity + (booking.quantity === 1 ? " ticket" : " tickets")),
    el("p", {}, "Event date · " + formatEventDate(booking.eventDate)),
    ...(booking.status === "paid" || booking.status === "checked_in"
      ? [el("p", {}, "Payment date · " + (booking.paidAt ? formatDateTime(booking.paidAt) : "Unavailable"))]
      : []),
    ...(booking.status === "refunded"
      ? [el("p", {}, "Refund amount · " + formatMoney(booking.refundKobo))]
      : []),
    el("p", { className: "booking-total" }, formatMoney(booking.totalKobo)),
  ]);
  const status = el("span", { className: "status-pill status-" + booking.status }, booking.status);
  const actions = el("div", { className: "booking-actions" }, [status]);
  if (booking.status === "paid" && booking.ticketCode) {
    const canvas = el("canvas", { className: "ticket-qr" });
    try {
      renderQrCode(canvas, booking.ticketCode);
      const ticketCode = el("code", { className: "ticket-code" }, booking.ticketCode);
      const copyButton = el("button", { className: "button button-secondary ticket-code-copy", type: "button" },
        "Copy ticket code");
      copyButton.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(booking.ticketCode);
          copyButton.textContent = "Copied";
          window.setTimeout(() => { copyButton.textContent = "Copy ticket code"; }, 1500);
        } catch {
          copyButton.textContent = "Select code to copy";
          const selection = window.getSelection();
          const range = document.createRange();
          range.selectNodeContents(ticketCode);
          selection.removeAllRanges();
          selection.addRange(range);
        }
      });
      details.append(el("div", { className: "ticket-qr-panel" }, [
        el("span", {}, "Show this code at the event entrance"),
        canvas,
        el("span", {}, "Ticket code"),
        ticketCode,
        copyButton,
      ]));
    } catch {
      details.append(el("p", { className: "payment-message error" }, "The ticket code could not be displayed."));
    }
  }

  if (booking.status === "paid" && booking.eventExpired) {
    actions.append(el("span", { className: "no-show", role: "text" }, "No show"));
  }
  if (booking.status === "pending" && !booking.eventExpired) actions.append(renderPaymentForm(booking));
  if ((booking.status === "paid" || booking.status === "pending") && !booking.eventExpired) {
    const cancel = el("button", { className: "button button-text", type: "button" },
      booking.status === "paid" ? "Cancel and request refund" : "Cancel booking");
    cancel.addEventListener("click", async () => {
      cancel.disabled = true;
      try {
        const quote = await previewRefund(booking.reference);
        const message = booking.status === "paid"
          ? "Cancel this booking? Your refund will be " + formatMoney(quote.refundKobo) + "."
          : "Cancel this unpaid booking and release its tickets?";
        const confirmed = await confirmAction({
          title: "Cancel this booking?",
          message,
          confirmLabel: booking.status === "paid" ? "Cancel and request refund" : "Cancel booking",
          cancelLabel: "Keep booking",
        });
        if (!confirmed) {
          cancel.disabled = false;
          return;
        }
        await cancelBooking(booking.reference);
        await loadTickets();
      } catch (error) {
        showStatus(error?.error?.message ?? "That booking could not be cancelled.", "error");
        cancel.disabled = false;
      }
    });
    actions.append(cancel);
  }
  return el("article", { className: "booking-card" }, [details, actions]);
}

// Let an attendee pay for a pending booking, including one created from a waitlist offer.
function renderPaymentForm(booking) {
  const maxAttempts = 3;
  let attempts = booking.paymentAttempts ?? 0;
  const code = el("input", {
    name: "cardCode", type: "text", inputMode: "numeric", autoComplete: "off",
    minLength: 4, maxLength: 4, pattern: "(4242|4000)", placeholder: "4242", required: true,
    title: "Enter 4242 to approve or 4000 to simulate a decline.",
    "aria-label": "Mock card code",
  });
  const message = el("p", { className: "payment-message", role: "status", hidden: true });
  const ticketLink = el("a", {
    className: "ticket-list-link",
    href: "/tickets.html#ticket-list",
    hidden: true,
  }, "View my tickets");
  const form = el("form", { className: "inline-payment" }, [
    code,
    el("button", {
      className: "button button-primary",
      type: "submit",
      disabled: attempts >= maxAttempts,
    }, "Pay now"),
    message,
    ticketLink,
  ]);
  if (attempts >= maxAttempts) {
    code.disabled = true;
    message.replaceChildren(
      el("span", { className: "payment-result-icon payment-result-icon-small payment-result-icon-failed", "aria-hidden": "true" }, "×"),
      document.createTextNode("Payment attempts used. This booking can no longer be paid."),
    );
    message.className = "payment-message error";
    message.hidden = false;
  }
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button");
    if (attempts >= maxAttempts) return;
    button.disabled = true;
    attempts += 1;
    try {
      await pay(booking.reference, { cardCode: code.value });
      message.replaceChildren(
        el("span", { className: "payment-result-icon payment-result-icon-small", "aria-hidden": "true" }, "✓"),
        el("span", { className: "qr-generating-icon", "aria-hidden": "true" }),
        document.createTextNode("Payment successful. Your ticket QR code is being generated…"),
      );
      message.className = "payment-message success";
      message.hidden = false;
      ticketLink.hidden = false;
      window.setTimeout(() => { loadTickets(); }, 5000);
    } catch (error) {
      const errorMessage = error?.error?.message ?? "Payment could not be completed.";
      if (error?.error?.code === "PAYMENT_ATTEMPTS_EXHAUSTED") attempts = maxAttempts;
      if (attempts >= maxAttempts) {
        message.replaceChildren(
          el("span", { className: "payment-result-icon payment-result-icon-small payment-result-icon-failed", "aria-hidden": "true" }, "×"),
          document.createTextNode("Payment failed after three attempts. " + errorMessage),
        );
        code.disabled = true;
      } else {
        message.textContent = errorMessage + " Attempt " + attempts + " of " + maxAttempts + ".";
      }
      message.className = "payment-message error";
      message.hidden = false;
      if (attempts >= maxAttempts) button.disabled = true;
    }
    if (attempts < maxAttempts && !ticketLink.hidden) button.disabled = true;
    else if (attempts < maxAttempts) button.disabled = false;
  });
  return form;
}

// Build an offer card with a button to accept the reserved seat.
function renderOffer(offer) {
  const details = el("div", { className: "booking-details" }, [
    el("h3", {}, offer.eventTitle),
    el("p", {}, offer.tierName),
    el("p", { className: "countdown", id: "offer-timer-" + offer.id }, "Checking offer time…"),
  ]);
  const accept = el("button", { className: "button button-primary", type: "button" }, "Accept offer");
  accept.addEventListener("click", async () => {
    accept.disabled = true;
    try {
      await acceptWaitlistOffer(offer.id);
      await loadTickets();
    } catch (error) {
      offerStatus.textContent = error?.error?.message ?? "This offer could not be accepted.";
      offerStatus.className = "loading-message error";
      accept.disabled = error?.error?.code === "OFFER_EXPIRED";
    }
  });
  return el("article", { className: "booking-card" }, [details, accept]);
}

// Update the offer countdown and disable acceptance when the offer expires.
function startOfferCountdown(offer) {
  const node = document.querySelector("#offer-timer-" + CSS.escape(offer.id));
  if (!node) return;
  const accept = node.closest(".booking-card").querySelector("button");
  const update = () => {
    const seconds = Math.max(0, Math.ceil((Date.parse(offer.expiresAt) - Date.now()) / 1000));
    if (seconds === 0) {
      node.textContent = "Offer expired";
      accept.disabled = true;
      return false;
    }
    node.textContent = "Offer expires in " + Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
    return true;
  };
  update();
  const timer = window.setInterval(() => {
    if (!update()) window.clearInterval(timer);
  }, 1000);
}

await loadTickets();
