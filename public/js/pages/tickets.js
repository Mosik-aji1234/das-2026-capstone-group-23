import { cancelBooking, getCurrentUser, listMyBookings } from "../api.js";
import { renderAccountNavigation } from "../navigation.js";
import { getSessionUser } from "../session.js";
import { el, formatMoney } from "../ui.js";

const statusNode = document.querySelector("#tickets-status");
const ticketList = document.querySelector("#ticket-list");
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

// Build one private booking card and allow its owner to cancel an unpaid booking.
function renderBooking(booking) {
  const details = el("div", { className: "booking-details" }, [
    el("p", { className: "eyebrow" }, booking.reference),
    el("h3", {}, booking.eventTitle),
    el("p", {}, booking.tierName + " · " + booking.quantity + (booking.quantity === 1 ? " ticket" : " tickets")),
    el("p", { className: "booking-total" }, formatMoney(booking.totalKobo)),
  ]);
  const status = el("span", { className: "status-pill status-" + booking.status }, booking.status);
  const actions = el("div", { className: "booking-actions" }, [status]);

  if (booking.status === "pending") {
    const cancel = el("button", { className: "button button-text", type: "button" }, "Cancel booking");
    cancel.addEventListener("click", async () => {
      cancel.disabled = true;
      try {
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

await loadTickets();
