import { login, signup } from "../api.js";
import { el } from "../ui.js";

const nextPage = new URLSearchParams(window.location.search).get("next");

const rotatingText = document.querySelector("#auth-rotating-text");
if (rotatingText && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const onLoginPage = window.location.pathname === "/login.html";
  const messages = onLoginPage
    ? [
        "Log in to book tickets securely.",
        "Keep every ticket in one place.",
        "Manage your events with confidence.",
      ]
    : [
        "Join Ticketly to book tickets securely.",
        "Discover the next event worth attending.",
        "Create once. Manage every ticket.",
      ];
  let messageIndex = 0;
  let characterIndex = 0;
  let deleting = false;

  window.setInterval(() => {
    const message = messages[messageIndex];

    if (deleting) {
      characterIndex -= 1;
      rotatingText.textContent = message.slice(0, characterIndex);
      if (characterIndex === 0) {
        deleting = false;
        messageIndex = (messageIndex + 1) % messages.length;
      }
    } else {
      characterIndex += 1;
      rotatingText.textContent = message.slice(0, characterIndex);
      if (characterIndex === message.length) {
        deleting = true;
      }
    }
  }, 55);
}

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

const loginForm = document.querySelector("#login-form");
if (loginForm) {
  const signupLink = document.querySelector(".auth-switch a");
  if (signupLink && nextPage) {
    signupLink.href = "/signup.html?next=" + encodeURIComponent(nextPage);
  }
  connectForm(
    loginForm,
    document.querySelector("#login-message"),
    login,
    "Logging in…",
  );
}

const signupForm = document.querySelector("#signup-form");
if (signupForm) {
  const loginLink = document.querySelector(".auth-switch a");
  if (loginLink && nextPage) {
    loginLink.href = "/login.html?next=" + encodeURIComponent(nextPage);
  }
  connectForm(
    signupForm,
    document.querySelector("#signup-message"),
    signup,
    "Creating account…",
  );
}
