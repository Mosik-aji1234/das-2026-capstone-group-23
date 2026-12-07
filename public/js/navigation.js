import { clearSession, getSessionUser } from "./session.js";
import { el } from "./ui.js";
import { getCurrentUser } from "./api.js";

// Show sign-in links or only the dashboard link for the saved account role.
export async function renderAccountNavigation(container) {
  if (!container) return;
  let user = getSessionUser();
  if (user) {
    try {
      user = (await getCurrentUser()).user;
    } catch (error) {
      if (error?.error?.code === "UNAUTHENTICATED") {
        clearSession();
        user = null;
      }
    }
  }
  if (!user) {
    container.replaceChildren(
      el("a", { className: "nav-account-link", href: "/login.html" }, "Log in / Sign up"),
    );
    return;
  }

  const roleLink = user.role === "organizer"
    ? el("a", { className: "nav-account-link", href: "/organizer.html" }, "Organizer dashboard")
    : user.role === "attendee"
      ? el("a", { className: "nav-account-link", href: "/tickets.html" }, "My tickets")
      : user.role === "staff"
        ? el("a", { className: "nav-account-link", href: "/checkin.html" }, "Staff check-in")
      : null;
  const signOut = el("button", { className: "nav-signout", type: "button" }, "Sign out");
  signOut.addEventListener("click", () => {
    clearSession();
    window.location.href = "/";
  });
  container.replaceChildren(
    el("span", { className: "nav-user" }, user.email),
    ...(roleLink ? [roleLink] : []),
    signOut,
  );
}
