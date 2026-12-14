import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

// Require a dedicated signing secret so ticket codes cannot be forged with login keys.
export function requireTicketTokenSecret(secret, authSecret) {
  if (typeof secret !== "string" || Buffer.byteLength(secret, "utf8") < 32) {
    throw new DomainError("CONFIGURATION", "Set TICKET_TOKEN_SECRET to a random value of at least 32 bytes.");
  }
  if (secret === authSecret) {
    throw new DomainError("CONFIGURATION", "Ticket and login token secrets must be different.");
  }
  return secret;
}

// Sign only a booking reference and the issue time; do not include attendee details.
export function signTicketToken(reference, secret, issuedAt = Date.now()) {
  const key = requireTicketTokenSecret(secret);
  if (typeof reference !== "string" || !/^ET-[A-HJ-NP-Z2-9]{8}$/.test(reference)) {
    throw new DomainError("VALIDATION", "A valid booking reference is required for a ticket code.");
  }
  const timestamp = Math.floor(Number(issuedAt) / 1000);
  if (!Number.isSafeInteger(timestamp) || timestamp < 0) {
    throw new DomainError("VALIDATION", "Ticket issue time must be a valid timestamp.");
  }
  const payload = reference + "." + timestamp.toString(36);
  const signature = createHmac("sha256", key).update(payload).digest("base64url");
  return payload + "." + signature;
}

// Verify token shape and signature using a constant-time byte comparison.
export function verifyTicketToken(token, secret) {
  const key = requireTicketTokenSecret(secret);
  if (typeof token !== "string" || token.length > 128) {
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }
  const pieces = token.split(".");
  if (pieces.length !== 3 || !/^ET-[A-HJ-NP-Z2-9]{8}$/.test(pieces[0])
    || !/^[0-9a-z]{1,10}$/.test(pieces[1]) || !/^[A-Za-z0-9_-]{43}$/.test(pieces[2])) {
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }
  const payload = pieces[0] + "." + pieces[1];
  const expected = createHmac("sha256", key).update(payload).digest();
  let supplied;
  try {
    supplied = Buffer.from(pieces[2], "base64url");
  } catch {
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }
  if (supplied.toString("base64url") !== pieces[2]) {
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }
  if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
    throw new DomainError("INVALID", "Ticket code is invalid.");
  }
  const issuedAt = Number.parseInt(pieces[1], 36);
  if (!Number.isSafeInteger(issuedAt)) throw new DomainError("INVALID", "Ticket code is invalid.");
  return { reference: pieces[0], issuedAt };
}
