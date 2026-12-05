import { DomainError } from "./errors.js";

// Stable merge sort that returns a new array and does not edit the input.
export function mergeSort(items, compare) {
  if (!Array.isArray(items)) {
    throw new DomainError("VALIDATION", "Items to sort must be an array.");
  }
  if (typeof compare !== "function") {
    throw new DomainError("VALIDATION", "A comparison function is required.");
  }

  const source = [...items];

  // Sort one half recursively, then merge the ordered halves together.
  function sortRange(start, end) {
    if (end - start <= 1) return source.slice(start, end);

    const middle = Math.floor((start + end) / 2);
    const left = sortRange(start, middle);
    const right = sortRange(middle, end);
    const merged = [];
    let leftIndex = 0;
    let rightIndex = 0;

    while (leftIndex < left.length && rightIndex < right.length) {
      // Choosing the left item on equality preserves the original order.
      if (compare(left[leftIndex], right[rightIndex]) <= 0) {
        merged.push(left[leftIndex]);
        leftIndex += 1;
      } else {
        merged.push(right[rightIndex]);
        rightIndex += 1;
      }
    }

    return merged.concat(left.slice(leftIndex), right.slice(rightIndex));
  }

  return sortRange(0, source.length);
}
