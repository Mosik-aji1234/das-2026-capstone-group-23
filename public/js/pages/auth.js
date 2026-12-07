import { login, signup } from "../api.js";
import { el } from "../ui.js";

const nextPage = new URLSearchParams(window.location.search).get("next");

// Show a success or error message without inserting HTML into the page.
function showMessage(node, message, kind) {
  node.textContent = message;
  node.className = "form-message" + (kind ? " " + kind : "");
  node.hidden = message === "";
}

// Send the person to a same-site page that matches their authenticated role.
function goToAccount(user) {
  if (nextPage?.startsWith("/event.html?") && user.role === "attendee") {
    window.location.href = nextPage;
    return;
  }
  if (nextPage === "/tickets.html" && user.role === "attendee") {
    window.location.href = nextPage;
  } else if (nextPage === "/organizer.html" && user.role === "organizer") {
    window.location.href = nextPage;
  } else {
    window.location.href = user.role === "organizer"
      ? "/organizer.html"
      : user.role === "attendee" ? "/tickets.html"
        : user.role === "staff" ? "/checkin.html" : "/";
  }
}

// Wire either account form to the API and display its loading or error state.
function connectForm(form, messageNode, action, loadingText) {
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const button = form.querySelector("button[type='submit']");
    const originalText = button.textContent;
    const values = Object.fromEntries(new FormData(form).entries());
    button.disabled = true;
    button.textContent = loadingText;
    showMessage(messageNode, "Working securely with your account…", "loading");
    try {
      const result = await action(values);
      showMessage(messageNode, "Account ready. Redirecting…", "success");
      goToAccount(result.user);
    } catch (error) {
      showMessage(messageNode, error?.error?.message ?? "We could not complete that request.", "error");
      button.disabled = false;
      button.textContent = originalText;
    }
  });
}

connectForm(
  document.querySelector("#login-form"),
  document.querySelector("#login-message"),
  login,
  "Logging in…",
);
connectForm(
  document.querySelector("#signup-form"),
  document.querySelector("#signup-message"),
  signup,
  "Creating account…",
);
