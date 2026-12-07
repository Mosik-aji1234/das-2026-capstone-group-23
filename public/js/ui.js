// Build a DOM node from properties and child nodes without parsing HTML strings.
export function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === null || value === undefined || value === false) continue;
    if (key === "className") {
      node.className = value;
    } else if (key === "htmlFor") {
      node.htmlFor = value;
    } else if (key.startsWith("on") && typeof value === "function") {
      node.addEventListener(key.slice(2).toLocaleLowerCase(), value);
    } else if (key in node && !key.startsWith("aria-") && key !== "role") {
      node[key] = value;
    } else {
      node.setAttribute(key, value === true ? "" : String(value));
    }
  }

  const items = Array.isArray(children) ? children : [children];
  for (const child of items.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

// Format whole kobo as a rounded Naira amount in one place for all pages.
export function formatMoney(priceKobo) {
  if (!Number.isSafeInteger(priceKobo) || priceKobo < 0) {
    throw new TypeError("Price must be a non-negative whole number of kobo.");
  }
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(priceKobo / 100);
}

// Show a friendly date and time using the browser's local timezone.
export function formatEventDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date to be announced";
  return new Intl.DateTimeFormat("en-NG", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
