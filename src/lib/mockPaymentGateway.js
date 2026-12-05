import { newId } from "../domain/ids.js";

// Simulate a payment result without accepting or storing a card number.
export async function charge({ decline = false } = {}) {
  if (decline) return { status: "declined" };
  return { status: "succeeded", transactionId: newId() };
}
