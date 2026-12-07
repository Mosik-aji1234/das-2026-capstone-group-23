import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

const TOKEN_LIFETIME_SECONDS = 60 * 60;
const ROLES = new Set(["attendee", "organizer", "staff"]);

// Require a long environment-provided key and never substitute a default secret.
export function requireTokenSecret(secret) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new DomainError("CONFIGURATION", "Set AUTH_TOKEN_SECRET to a random value of at least 32 bytes.");
  }
  return secret;
}

// Encode one JSON token section using the URL-safe base64 alphabet.
function encodePart(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

// Create the HS256 signature for the two encoded token sections.
function signatureFor(unsignedToken, secret) {
  return createHmac("sha256", secret).update(unsignedToken).digest();
}

// Sign a short-lived token containing only the account id and role claims.
export function signToken(user, secret, options = {}) {
  const key = requireTokenSecret(secret);
  const nowSeconds = Number.isInteger(options.nowSeconds)
    ? options.nowSeconds
    : Math.floor(Date.now() / 1000);
  const expiresInSeconds = Number.isInteger(options.expiresInSeconds)
    ? options.expiresInSeconds
    : TOKEN_LIFETIME_SECONDS;
  if (!user || typeof user.id !== "string" || !ROLES.has(user.role)) {
    throw new DomainError("VALIDATION", "A valid account is required to issue a token.");
  }

  const header = encodePart({ alg: "HS256", typ: "JWT" });
  const payload = encodePart({ sub: user.id, role: user.role, iat: nowSeconds, exp: nowSeconds + expiresInSeconds });
  const unsignedToken = header + "." + payload;
  const signature = signatureFor(unsignedToken, key).toString("base64url");
  return unsignedToken + "." + signature;
}

// Verify token structure, HS256 signature, role, and expiration before returning claims.
export function verifyToken(token, secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const key = requireTokenSecret(secret);
  try {
    if (typeof token !== "string") throw new Error("Invalid token.");
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("Invalid token.");
    const [headerText, payloadText, signatureText] = parts;
    const header = JSON.parse(Buffer.from(headerText, "base64url").toString("utf8"));
    const payload = JSON.parse(Buffer.from(payloadText, "base64url").toString("utf8"));
    if (header.alg !== "HS256" || header.typ !== "JWT") throw new Error("Invalid token.");

    const actualSignature = Buffer.from(signatureText, "base64url");
    const expectedSignature = signatureFor(headerText + "." + payloadText, key);
    if (actualSignature.length !== expectedSignature.length
      || !timingSafeEqual(actualSignature, expectedSignature)) throw new Error("Invalid token.");
    if (typeof payload.sub !== "string" || payload.sub === ""
      || !ROLES.has(payload.role) || !Number.isInteger(payload.exp)
      || payload.exp <= nowSeconds || !Number.isInteger(payload.iat)
      || payload.iat > nowSeconds + 30) throw new Error("Invalid token.");
    return { userId: payload.sub, role: payload.role, issuedAt: payload.iat, expiresAt: payload.exp };
  } catch {
    throw new DomainError("UNAUTHENTICATED", "A valid, unexpired bearer token is required.");
  }
}
