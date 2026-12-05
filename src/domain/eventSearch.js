import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

// Validate a date-only value or ISO timestamp and return its calendar day.
function dateParts(value, label) {
  if (typeof value !== "string") {
    throw new DomainError("VALIDATION", `${label} must be an ISO date or timestamp.`);
  }

  const day = value.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) {
    throw new DomainError("VALIDATION", `${label} must be an ISO date or timestamp.`);
  }

  const parsedDay = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== day) {
    throw new DomainError("VALIDATION", `${label} must be a real calendar date.`);
  }

  if (value.length > 10) {
    const validTimestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value);
    if (!validTimestamp || !Number.isFinite(Date.parse(value))) {
      throw new DomainError("VALIDATION", `${label} must be a valid ISO timestamp.`);
    }
  }

  return {
    day,
    dateOnly: value.length === 10,
    timestamp: Date.parse(value.length === 10 ? `${value}T00:00:00.000Z` : value),
  };
}

// Ensure summaries have the fields needed by searching and sorting.
function validateSummaries(summaries) {
  if (!Array.isArray(summaries)) {
    throw new DomainError("VALIDATION", "Event summaries must be an array.");
  }

  for (const summary of summaries) {
    if (!summary || typeof summary !== "object" || Array.isArray(summary)
      || typeof summary.id !== "string" || typeof summary.title !== "string"
      || typeof summary.city !== "string" || typeof summary.venue !== "string") {
      throw new DomainError("VALIDATION", "Every event summary needs an id, title, city, and venue.");
    }
    dateParts(summary.date, "Event date");
    const tiers = summary.tiers ?? [];
    if (!Array.isArray(tiers)) {
      throw new DomainError("VALIDATION", "Event tiers must be an array.");
    }
    for (const tier of tiers) {
      if (!tier || !Number.isSafeInteger(tier.priceKobo) || tier.priceKobo < 0
        || !Number.isSafeInteger(tier.capacity) || tier.capacity < 1
        || !Number.isSafeInteger(tier.sold) || tier.sold < 0 || tier.sold > tier.capacity) {
        throw new DomainError("VALIDATION", "Each ticket tier needs a valid price and inventory.");
      }
    }
  }
}

// Return the cheapest tier price, or null when there are no ticket tiers.
function cheapestPrice(summary) {
  const tiers = summary.tiers ?? [];
  if (tiers.length === 0) return null;
  return Math.min(...tiers.map((tier) => tier.priceKobo));
}

// Return all remaining seats across an event's ticket tiers.
function availableSeats(summary) {
  return (summary.tiers ?? []).reduce((total, tier) => total + tier.capacity - tier.sold, 0);
}

// Compare text without case sensitivity and without changing either value.
function compareText(left, right) {
  const normalizedLeft = left.toLocaleLowerCase("en");
  const normalizedRight = right.toLocaleLowerCase("en");
  if (normalizedLeft < normalizedRight) return -1;
  if (normalizedLeft > normalizedRight) return 1;
  return 0;
}

// Apply text, city, date, price, and availability filters to event summaries.
export function filterEvents(summaries, criteria = {}) {
  validateSummaries(summaries);
  if (!criteria || typeof criteria !== "object" || Array.isArray(criteria)) {
    throw new DomainError("VALIDATION", "Search criteria must be an object.");
  }

  const q = criteria.q === undefined ? "" : criteria.q;
  const city = criteria.city === undefined ? "" : criteria.city;
  if (typeof q !== "string" || typeof city !== "string") {
    throw new DomainError("VALIDATION", "Search text and city must be strings.");
  }

  const query = q.trim().toLocaleLowerCase("en");
  const wantedCity = city.trim().toLocaleLowerCase("en");
  const from = criteria.from === undefined ? undefined : dateParts(criteria.from, "Start date");
  const to = criteria.to === undefined ? undefined : dateParts(criteria.to, "End date");
  const maxPrice = criteria.maxPriceCents;
  if (maxPrice !== undefined && (!Number.isSafeInteger(maxPrice) || maxPrice < 0)) {
    throw new DomainError("VALIDATION", "Maximum price must be a non-negative whole number.");
  }
  if (criteria.onlyAvailable !== undefined && typeof criteria.onlyAvailable !== "boolean") {
    throw new DomainError("VALIDATION", "onlyAvailable must be true or false.");
  }

  return summaries.filter((summary) => {
    const searchableText = `${summary.title} ${summary.venue}`.toLocaleLowerCase("en");
    if (query && !searchableText.includes(query)) return false;
    if (wantedCity && summary.city.toLocaleLowerCase("en") !== wantedCity) return false;

    const eventDate = dateParts(summary.date, "Event date");
    if (from && (from.dateOnly
      ? eventDate.day < from.day : eventDate.timestamp < from.timestamp)) return false;
    if (to && (to.dateOnly
      ? eventDate.day > to.day : eventDate.timestamp > to.timestamp)) return false;

    if (maxPrice !== undefined) {
      const price = cheapestPrice(summary);
      // Build 2 names this maxPriceCents; values are whole kobo in this project.
      if (price === null || price > maxPrice) return false;
    }
    if (criteria.onlyAvailable === true && availableSeats(summary) === 0) return false;
    return true;
  });
}

// Sort summaries by date, cheapest price, or available inventory with stable ties.
export function sortEvents(summaries, sortBy) {
  validateSummaries(summaries);
  if (!["date", "price", "availability"].includes(sortBy)) {
    throw new DomainError("VALIDATION", "Sort must be date, price, or availability.");
  }

  // Compare the selected field, then use title and id to break ties.
  function compareEvents(left, right) {
    let result = 0;
    if (sortBy === "date") {
      const leftDay = dateParts(left.date, "Event date").day;
      const rightDay = dateParts(right.date, "Event date").day;
      result = leftDay < rightDay ? -1 : leftDay > rightDay ? 1 : 0;
    } else if (sortBy === "price") {
      const leftPrice = cheapestPrice(left);
      const rightPrice = cheapestPrice(right);
      if (leftPrice === null && rightPrice !== null) result = 1;
      else if (leftPrice !== null && rightPrice === null) result = -1;
      else if (leftPrice !== null && rightPrice !== null) result = leftPrice - rightPrice;
    } else {
      result = availableSeats(right) - availableSeats(left);
    }

    if (result !== 0) return result;
    const titleOrder = compareText(left.title, right.title);
    if (titleOrder !== 0) return titleOrder;
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  }

  return mergeSort(summaries, compareEvents);
}

// Filter first, then sort the new list using the requested ordering.
export function searchEvents(summaries, criteria, sortBy) {
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
