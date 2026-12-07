import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";

const ALLOWED_ROLES = new Set(["attendee", "organizer", "staff"]);

// Return only public account fields; never include the password hash.
function publicUser(user) {
  return { id: user.id, email: user.email, role: user.role };
}

// Validate and normalize the signup details before saving any account data.
function validateSignup(details) {
  if (!details || typeof details !== "object" || Array.isArray(details)) {
    throw new DomainError("VALIDATION", "Account details are required.");
  }
  const email = typeof details.email === "string" ? details.email.trim().toLowerCase() : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new DomainError("VALIDATION", "Enter a valid email address.");
  }
  if (typeof details.password !== "string" || details.password.length < 8) {
    throw new DomainError("VALIDATION", "Password must be at least 8 characters long.");
  }
  const role = details.role === undefined ? "attendee" : details.role;
  if (!ALLOWED_ROLES.has(role)) {
    throw new DomainError("VALIDATION", "Choose attendee, organizer, or staff as the account role.");
  }
  return { email, password: details.password, role };
}

// Create an account with a salted password hash and return a signed login token.
export async function signup(repository, tokenSecret, details) {
  const input = validateSignup(details);
  if (await repository.getUserByEmail(input.email)) {
    throw new DomainError("EMAIL_TAKEN", "An account with this email already exists.");
  }
  const user = {
    id: newId(),
    email: input.email,
    passwordHash: await hashPassword(input.password),
    role: input.role,
  };
  const savedUser = await repository.createUser(user);
  const safeUser = publicUser(savedUser);
  return { user: safeUser, token: signToken(safeUser, tokenSecret) };
}

// Verify credentials and use one generic error for unknown emails and wrong passwords.
export async function login(repository, tokenSecret, details) {
  const email = typeof details?.email === "string" ? details.email.trim().toLowerCase() : "";
  const password = typeof details?.password === "string" ? details.password : "";
  const user = await repository.getUserByEmail(email);
  const validPassword = await verifyPassword(password, user?.passwordHash);
  if (!user || !validPassword) {
    throw new DomainError("INVALID_CREDENTIALS", "Email or password is incorrect.");
  }
  const safeUser = publicUser(user);
  return { user: safeUser, token: signToken(safeUser, tokenSecret) };
}

// Return the authenticated account's public profile.
export async function getCurrentUser(repository, userId) {
  const user = await repository.getUserById(userId);
  if (!user || !ALLOWED_ROLES.has(user.role)) {
    throw new DomainError("UNAUTHENTICATED", "A valid, unexpired bearer token is required.");
  }
  return publicUser(user);
}
