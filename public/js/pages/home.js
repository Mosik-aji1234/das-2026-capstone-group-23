import { listEvents } from "../api.js";
import { el, formatEventDate, formatMoney } from "../ui.js";
import { renderAccountNavigation } from "../navigation.js";

const filterForm = document.querySelector("#filters");
const eventList = document.querySelector("#event-list");
const resultCount = document.querySelector("#result-count");
const emptyState = document.querySelector("#empty-state");
const citySelect = document.querySelector("#city");
renderAccountNavigation(document.querySelector("#account-nav"));

// Add each sample city to the filter menu without duplicating an existing option.
async function fillCityOptions() {
  const { events } = await listEvents();
  const cities = [...new Set(events.map((event) => event.city))].sort((a, b) => a.localeCompare(b));
  for (const city of cities) {
    citySelect.append(el("option", { value: city }, city));
  }
}

// Build one event card using only text nodes for event-supplied values.
function eventCard(event, index) {
  const ticketsLeft = event.totalAvailable;
  const lowestPrice = Math.min(...event.tiers.map((tier) => tier.priceKobo));
  const expired = event.status === "expired";
  const art = el("div", { className: "event-art theme-" + ["green", "orange", "blue", "lilac"][index % 4] }, [
    el("span", { className: "art-index", "aria-hidden": "true" }, String(index + 1).padStart(2, "0")),
    el("span", { className: "art-kind" }, event.kind ?? "Event"),
  ]);
  const detailsLink = expired
    ? el("span", { className: "expired-link" }, "Expired")
    : el("a", {
    className: "event-link",
    href: "/event.html?id=" + encodeURIComponent(event.id),
  }, ["View event ", el("span", { "aria-hidden": "true" }, "↗")]);

  return el("article", { className: "event-card" }, [
    art,
    el("div", { className: "event-card-body" }, [
      el("div", { className: "event-meta" }, [
        el("span", {}, formatEventDate(event.date)),
        el("span", {}, event.city),
      ]),
      el("h3", {}, event.title),
      el("div", { className: "event-card-bottom" }, [
        el("div", {}, [
          el("span", { className: "price-caption" }, "Tickets from"),
          el("span", { className: "event-price" }, formatMoney(lowestPrice)),
          el("p", {
            className: "event-availability" + (ticketsLeft === 0 || expired ? " sold-out" : ""),
          }, expired ? "Expired" : ticketsLeft === 0 ? "Sold out" : ticketsLeft + " tickets left"),
        ]),
        detailsLink,
      ]),
    ]),
  ]);
}

// Read the filters and ask the mock API for the matching event list.
async function renderEvents(event) {
  if (event) event.preventDefault();
  eventList.setAttribute("aria-busy", "true");
  const formData = new FormData(filterForm);
  const criteria = {
    q: formData.get("q"),
    city: formData.get("city"),
    sortBy: formData.get("sortBy"),
    from: formData.get("from"),
    to: formData.get("to"),
    onlyAvailable: formData.get("onlyAvailable") === "on",
  };
  const maxPriceNaira = String(formData.get("maxPrice") ?? "").trim();
  if (maxPriceNaira !== "") criteria.maxPriceCents = Number(maxPriceNaira) * 100;

  try {
    const { events } = await listEvents(criteria);
    eventList.replaceChildren(...events.map(eventCard));
    resultCount.textContent = events.length + (events.length === 1 ? " event" : " events");
    emptyState.hidden = events.length > 0;
  } catch {
    eventList.replaceChildren();
    resultCount.textContent = "Events could not be loaded";
    emptyState.textContent = "Something went wrong while loading events. Please try again.";
    emptyState.hidden = false;
  } finally {
    eventList.setAttribute("aria-busy", "false");
  }
}

filterForm.addEventListener("submit", renderEvents);
filterForm.addEventListener("reset", () => window.setTimeout(() => renderEvents(), 0));

await fillCityOptions();
await renderEvents();
