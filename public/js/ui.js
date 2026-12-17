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

let confirmationSequence = 0;

// Ask for confirmation in a modal dialog and return whether the action was accepted.
export function confirmAction({ title, message, confirmLabel, cancelLabel }) {
  const id = "action-confirmation-" + ++confirmationSequence;
  const dialog = el("dialog", {
    className: "confirmation-dialog",
    "aria-labelledby": id + "-title",
    "aria-describedby": id + "-message",
  }, [
    el("h2", { id: id + "-title" }, title),
    el("p", { id: id + "-message" }, message),
  ]);
  const actions = el("div", { className: "confirmation-actions" });
  const cancel = el("button", {
    className: "button button-text",
    type: "button",
    autofocus: true,
  }, cancelLabel);
  const confirm = el("button", {
    className: "button button-primary",
    type: "button",
  }, confirmLabel);
  actions.append(cancel, confirm);
  dialog.append(actions);

  return new Promise((resolve) => {
    let confirmed = false;
    dialog.addEventListener("close", () => {
      dialog.remove();
      resolve(confirmed);
    }, { once: true });
    cancel.addEventListener("click", () => dialog.close());
    confirm.addEventListener("click", () => {
      confirmed = true;
      dialog.close();
    });
    document.body.append(dialog);
    dialog.showModal();
  });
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

// Show a full local date and time for payment records.
export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-NG", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}
