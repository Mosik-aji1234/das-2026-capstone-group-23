import { newId } from "../domain/ids.js";

// Simulate a payment result without accepting or storing a card number.
export async function charge({ decline = false } = {}) {
  if (decline) return { status: "declined" };
  return { status: "succeeded", transactionId: newId() };
}

// Record only a simulated refund result and whole-kobo amount, never payment credentials.
export async function refund({ transactionId, amountKobo }) {
  if (typeof transactionId !== "string" || !Number.isSafeInteger(amountKobo) || amountKobo < 0) {
    return { status: "failed" };
  }
  return { status: "succeeded", amountKobo };
}
