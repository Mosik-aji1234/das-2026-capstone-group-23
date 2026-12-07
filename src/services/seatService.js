// Keep a freed seat available if nobody is waiting, otherwise reserve it by FIFO order.
export async function offerReleasedSeats(repository, tierId, clock, offerDurationMs = 5 * 60 * 1000) {
  const offers = [];
  while (true) {
    const now = clock.now();
    const entry = await repository.offerNextWaitlistEntry(
      tierId,
      now.toISOString(),
      new Date(now.getTime() + offerDurationMs).toISOString(),
    );
    if (!entry) return offers;
    offers.push(entry);
  }
}
