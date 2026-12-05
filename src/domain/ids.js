import { randomInt, randomUUID } from "node:crypto";

const REFERENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

// UUIDs come from node:crypto, so IDs do not depend on Math.random.
export function newId() {
  return randomUUID();
}

// Avoid letters and digits that are easy to confuse when reading a code aloud.
export function newReference() {
  let code = "";

  for (let index = 0; index < 8; index += 1) {
    code += REFERENCE_ALPHABET[randomInt(REFERENCE_ALPHABET.length)];
  }

  return `ET-${code}`;
}
