const SESSION_KEY = "event-ticketing-session";

// Read the saved token and public profile without exposing malformed storage data.
export function getSession() {
  try {
    const saved = localStorage.getItem(SESSION_KEY);
    if (!saved) return null;
    const session = JSON.parse(saved);
    if (typeof session.token !== "string" || !session.user?.id || !session.user?.role) {
      clearSession();
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

// Save only the signed token and public user fields, never a password.
export function saveSession(session) {
  if (typeof session?.token !== "string" || !session.user) {
    throw new TypeError("A token and public user are required for the session.");
  }
  localStorage.setItem(SESSION_KEY, JSON.stringify({ token: session.token, user: session.user }));
}

// Remove the local token and profile when the person logs out or the token expires.
export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

// Return the saved bearer token, or an empty string for a signed-out visitor.
export function getToken() {
  return getSession()?.token ?? "";
}

// Return the saved public profile for showing role-specific navigation.
export function getSessionUser() {
  return getSession()?.user ?? null;
}
