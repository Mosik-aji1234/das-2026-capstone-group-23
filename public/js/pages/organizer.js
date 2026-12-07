import {
  addTier,
  createEvent,
  getCurrentUser,
  listOrganizerEvents,
  publishEvent,
  unpublishEvent,
} from "../api.js";
import { renderAccountNavigation } from "../navigation.js";
import { getSessionUser } from "../session.js";
import { el, formatEventDate, formatMoney } from "../ui.js";

const statusNode = document.querySelector("#organizer-status");
const eventList = document.querySelector("#organizer-events");
const createSection = document.querySelector("#create-event-section");
const createForm = document.querySelector("#create-event-form");
renderAccountNavigation(document.querySelector("#account-nav"));

// Display organizer dashboard progress and errors using plain text.
function showStatus(message, kind = "") {
  statusNode.textContent = message;
  statusNode.className = "loading-message" + (kind ? " " + kind : "");
  statusNode.hidden = message === "";
}

// Add a message to one event card after a tier or publishing action.
function showCardMessage(node, message, kind = "error") {
  node.textContent = message;
  node.className = "form-message " + kind;
  node.hidden = message === "";
}

// Load the organizer's own events and refresh their tier and publish controls.
async function loadEvents() {
  eventList.setAttribute("aria-busy", "true");
  try {
    const { events } = await listOrganizerEvents();
    eventList.replaceChildren(...events.map(renderOrganizerEvent));
    showStatus(events.length ? "Your event list is up to date." : "Create your first event to get started.");
  } catch (error) {
    if (error?.error?.code === "UNAUTHENTICATED") {
      window.location.href = "/login.html?next=/organizer.html";
      return;
    }
    if (error?.error?.code === "FORBIDDEN") {
      showStatus("This dashboard is for organizer accounts. Your account role cannot manage events.", "error");
    } else {
      showStatus(error?.error?.message ?? "Your events could not be loaded.", "error");
    }
    eventList.replaceChildren();
  } finally {
    eventList.setAttribute("aria-busy", "false");
  }
}

// Build an organizer-owned event card with draft tier and publishing controls.
function renderOrganizerEvent(event) {
  const message = el("p", { className: "form-message", role: "status", hidden: true });
  const tierItems = event.tiers.length
    ? event.tiers.map((tier) => el("li", {}, tier.name + " · " + formatMoney(tier.priceKobo)
      + " · " + tier.available + " available"))
    : [el("li", { className: "muted-text" }, "Add at least one tier before publishing.")];
  const children = [
    el("div", { className: "organizer-event-heading" }, [
      el("div", {}, [el("h3", {}, event.title), el("p", {}, event.city + " · " + formatEventDate(event.date))]),
      el("span", { className: "status-pill status-" + event.status }, event.status),
    ]),
    el("ul", { className: "organizer-tier-list" }, tierItems),
  ];

  if (event.status === "draft") {
    const tierForm = makeTierForm(event, message);
    const publish = el("button", {
      className: "button button-primary",
      type: "button",
      disabled: event.tiers.length === 0,
    }, "Publish event");
    publish.addEventListener("click", async () => {
      publish.disabled = true;
      try {
        await publishEvent(event.id);
        await loadEvents();
      } catch (error) {
        showCardMessage(message, error?.error?.message ?? "This event could not be published.");
        publish.disabled = false;
      }
    });
    children.push(tierForm, publish);
  } else {
    const unpublish = el("button", { className: "button button-text", type: "button" }, "Unpublish event");
    unpublish.addEventListener("click", async () => {
      unpublish.disabled = true;
      try {
        await unpublishEvent(event.id);
        await loadEvents();
      } catch (error) {
        showCardMessage(message, error?.error?.message ?? "This event could not be unpublished.");
        unpublish.disabled = false;
      }
    });
    children.push(unpublish);
  }
  children.push(message);
  return el("article", { className: "organizer-event-card" }, children);
}

// Create a labelled ticket-tier form that saves its price as whole kobo.
function makeTierForm(event, messageNode) {
  const formId = "tier-form-" + event.id;
  const name = el("input", { id: formId + "-name", name: "name", required: true });
  const price = el("input", {
    id: formId + "-price", name: "priceNaira", type: "number", min: 0, step: 1, required: true,
  });
  const capacity = el("input", {
    id: formId + "-capacity", name: "capacity", type: "number", min: 1, step: 1, required: true,
  });
  const form = el("form", { className: "tier-editor" }, [
    el("div", { className: "field" }, [el("label", { htmlFor: name.id }, "Ticket tier name"), name]),
    el("div", { className: "field" }, [el("label", { htmlFor: price.id }, "Price (₦)"), price]),
    el("div", { className: "field" }, [el("label", { htmlFor: capacity.id }, "Capacity"), capacity]),
    el("button", { className: "button button-secondary", type: "submit" }, "Add tier"),
  ]);
  form.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const button = form.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      await addTier(event.id, {
        name: name.value,
        priceKobo: Number(price.value) * 100,
        capacity: Number(capacity.value),
      });
      await loadEvents();
    } catch (error) {
      showCardMessage(messageNode, error?.error?.message ?? "The ticket tier could not be saved.");
      button.disabled = false;
    }
  });
  return form;
}

// Validate the signed-in role with the server and show its event form if allowed.
async function startDashboard() {
  if (!getSessionUser()) {
    window.location.href = "/login.html?next=/organizer.html";
    return;
  }
  try {
    const { user } = await getCurrentUser();
    if (user.role !== "organizer") {
      showStatus("This dashboard is for organizer accounts. Your account role cannot manage events.", "error");
      return;
    }
    createSection.hidden = false;
    createForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const button = createForm.querySelector("button[type='submit']");
      button.disabled = true;
      showStatus("Saving your event…", "loading");
      const values = Object.fromEntries(new FormData(createForm).entries());
      try {
        await createEvent(values);
        createForm.reset();
        await loadEvents();
      } catch (error) {
        showStatus(error?.error?.message ?? "Your event could not be saved.", "error");
      } finally {
        button.disabled = false;
      }
    });
    await loadEvents();
  } catch (error) {
    if (error?.error?.code === "UNAUTHENTICATED") {
      window.location.href = "/login.html?next=/organizer.html";
    } else {
      showStatus(error?.error?.message ?? "Your account could not be checked.", "error");
    }
  }
}

await startDashboard();
