import { performance } from "node:perf_hooks";
import { newId } from "../src/domain/ids.js";

const BOOKINGS = 100_000;
const LOOKUPS = 500;

// Compare a linear array search with an average O(1) Map lookup.
function main() {
  const bookings = Array.from({ length: BOOKINGS }, () => ({ id: newId() }));
  const byId = new Map(bookings.map((booking) => [booking.id, booking]));
  const targets = Array.from(
    { length: LOOKUPS },
    (_, index) => bookings[(index * 199) % BOOKINGS].id,
  );

  let arrayMatches = 0;
  const arrayStart = performance.now();
  for (const id of targets) {
    if (bookings.find((booking) => booking.id === id)) arrayMatches += 1;
  }
  const arrayTime = performance.now() - arrayStart;

  let mapMatches = 0;
  const mapStart = performance.now();
  for (const id of targets) {
    if (byId.get(id)) mapMatches += 1;
  }
  const mapTime = performance.now() - mapStart;

  console.log(`Looked up ${LOOKUPS} references among ${BOOKINGS.toLocaleString()} bookings.`);
  console.log(`Array.find: ${arrayTime.toFixed(2)} ms (${arrayMatches} found; O(n) per lookup).`);
  console.log(`Map.get:    ${mapTime.toFixed(2)} ms (${mapMatches} found; O(1) average per lookup).`);
  if (mapTime > 0) console.log(`Map was ${(arrayTime / mapTime).toFixed(1)}x faster on this run.`);
  console.log("Timings vary by computer; the growth rates are the main lesson.");
}

main();
