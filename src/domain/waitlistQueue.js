import { DomainError } from "./errors.js";

// A linked-list queue keeps the oldest item at the front without array.shift().
export class Queue {
  #head = null;
  #tail = null;
  #size = 0;

  // Add an item to the back in O(1) time.
  enqueue(value) {
    if (value === undefined) {
      throw new DomainError("VALIDATION", "A waitlist entry is required.");
    }

    const node = { value, next: null };

    if (this.#tail) {
      this.#tail.next = node;
    } else {
      this.#head = node;
    }

    this.#tail = node;
    this.#size += 1;
    return value;
  }

  // Remove and return the oldest item in O(1) time.
  dequeue() {
    if (!this.#head) return undefined;

    const value = this.#head.value;
    this.#head = this.#head.next;
    this.#size -= 1;

    if (!this.#head) this.#tail = null;
    return value;
  }

  // Read the oldest item without removing it in O(1) time.
  peek() {
    return this.#head?.value;
  }

  // Return the number of queued items in O(1) time.
  get size() {
    return this.#size;
  }
}
