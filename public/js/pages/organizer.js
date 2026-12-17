import {
  addTier,
  createEvent,
  editEvent,
  editTier,
  getCurrentUser,
  listOrganizerEvents,
  publishEvent,
  unpublishEvent,
} from "../api.js";
import { renderAccountNavigation } from "../navigation.js";
import { getSessionUser } from "../session.js";
import { confirmAction, el, formatEventDate, formatMoney } from "../ui.js";

const statusNode = document.querySelector("#organizer-status");
const eventList = document.querySelector("#organizer-events");
const createSection = document.querySelector("#create-event-section");
const createForm = document.querySelector("#create-event-form");
const publishDialog = document.querySelector("#publish-confirmation");
const publishEventName = document.querySelector("#publish-event-name");
const publishError = document.querySelector("#publish-confirmation-error");
const confirmPublish = document.querySelector("#confirm-publish");
const cancelPublish = document.querySelector("#cancel-publish");
let pendingPublish = null;
let isPublishing = false;
renderAccountNavigation(document.querySelector("#account-nav"));

cancelPublish.addEventListener("click", () => publishDialog.close());
publishDialog.addEventListener("cancel", (event) => {
  if (isPublishing) event.preventDefault();
});
confirmPublish.addEventListener("click", async () => {
  if (!pendingPublish || isPublishing) return;
  isPublishing = true;
  confirmPublish.disabled = true;
  cancelPublish.disabled = true;
  publishError.hidden = true;
  try {
    await publishEvent(pendingPublish.event.id);
    publishDialog.close();
    pendingPublish = null;
    await loadEvents();
  } catch (error) {
    publishError.textContent = error?.error?.message ?? "This event could not be published.";
    publishError.hidden = false;
  } finally {
    isPublishing = false;
    confirmPublish.disabled = false;
    cancelPublish.disabled = false;
  }
});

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
    children.push(makeEventEditForm(event, message));
    const existingTierForms = event.tiers.map((tier) => makeTierForm(event, message, tier));
    const tierForm = makeTierForm(event, message);
    const publish = el("button", {
      className: "button button-primary",
      type: "button",
      disabled: event.tiers.length === 0,
    }, "Publish event");
    publish.addEventListener("click", () => {
      pendingPublish = { event };
      publishEventName.textContent = event.title;
      publishError.hidden = true;
      publishDialog.showModal();
    });
    children.push(...existingTierForms, tierForm, publish);
  } else {
    const unpublish = el("button", { className: "button button-text", type: "button" }, "Unpublish event");
    unpublish.addEventListener("click", async () => {
      try {
        const confirmed = await confirmAction({
          title: "Unpublish this event?",
          message: "It will no longer be visible to attendees, but you can publish it again later.",
          confirmLabel: "Unpublish event",
          cancelLabel: "Keep published",
        });
        if (!confirmed) return;
        unpublish.disabled = true;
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

// Edit draft event details without exposing edit controls for published events.
function makeEventEditForm(event, messageNode) {
  const formId = "event-edit-" + event.id;
  const title = el("input", { id: formId + "-title", name: "title", required: true, value: event.title });
  const city = el("input", { id: formId + "-city", name: "city", required: true, value: event.city });
  const venue = el("input", { id: formId + "-venue", name: "venue", required: true, value: event.venue });
  const date = el("input", {
    id: formId + "-date", name: "date", type: "date", required: true,
    value: event.date.slice(0, 10),
  });
  const form = el("form", { className: "organizer-form" }, [
    el("h3", {}, "Edit draft event"),
    el("div", { className: "field" }, [el("label", { htmlFor: title.id }, "Event title"), title]),
    el("div", { className: "field" }, [el("label", { htmlFor: city.id }, "City"), city]),
    el("div", { className: "field" }, [el("label", { htmlFor: venue.id }, "Venue"), venue]),
    el("div", { className: "field" }, [el("label", { htmlFor: date.id }, "Date"), date]),
    el("button", { className: "button button-secondary", type: "submit" }, "Save event"),
  ]);
  form.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const button = form.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      await editEvent(event.id, {
        title: title.value,
        city: city.value,
        venue: venue.value,
        date: date.value,
      });
      await loadEvents();
    } catch (error) {
      showCardMessage(messageNode, error?.error?.message ?? "The draft event could not be saved.");
      button.disabled = false;
    }
  });
  return form;
}

// Create a labelled ticket-tier form that saves its price as whole kobo.
function makeTierForm(event, messageNode, tier = null) {
  const formId = "tier-form-" + event.id + (tier ? "-" + tier.id : "-new");
  const name = el("input", { id: formId + "-name", name: "name", required: true, value: tier?.name ?? "" });
  const price = el("input", {
    id: formId + "-price", name: "priceNaira", type: "number", min: 0, step: 1, required: true,
    value: tier ? String(tier.priceKobo / 100) : "",
  });
  const capacity = el("input", {
    id: formId + "-capacity", name: "capacity", type: "number", min: 1, step: 1, required: true,
    value: tier ? String(tier.capacity) : "",
  });
  const form = el("form", { className: "tier-editor" }, [
    el("div", { className: "field" }, [el("label", { htmlFor: name.id }, tier ? "Edit tier name" : "Ticket tier name"), name]),
    el("div", { className: "field" }, [el("label", { htmlFor: price.id }, "Price (₦)"), price]),
    el("div", { className: "field" }, [el("label", { htmlFor: capacity.id }, "Capacity"), capacity]),
    el("button", { className: "button button-secondary", type: "submit" }, tier ? "Save tier" : "Add tier"),
  ]);
  form.addEventListener("submit", async (submitEvent) => {
    submitEvent.preventDefault();
    const button = form.querySelector("button[type='submit']");
    button.disabled = true;
    try {
      const details = {
        name: name.value,
        priceKobo: Number(price.value) * 100,
        capacity: Number(capacity.value),
      };
      if (tier) {
        await editTier(event.id, tier.id, details);
      } else {
        await addTier(event.id, details);
      }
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
