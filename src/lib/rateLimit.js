import { DomainError } from "../domain/errors.js";

// Create a small per-IP fixed-window limiter for sensitive endpoints.
export function createRateLimiter({ limit = 10, windowMs = 60_000, now = Date.now } = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(windowMs) || windowMs < 1) {
    throw new TypeError("Rate limit and window must be positive whole numbers.");
  }
  const attempts = new Map();

  return function enforceLimit(request) {
    const time = now();
    const ip = request?.socket?.remoteAddress ?? "unknown";
    for (const [address, bucket] of attempts) {
      if (time - bucket.startedAt >= windowMs) attempts.delete(address);
    }
    const bucket = attempts.get(ip);
    if (!bucket || time - bucket.startedAt >= windowMs) {
      if (attempts.size >= 10_000) attempts.delete(attempts.keys().next().value);
      attempts.set(ip, { startedAt: time, count: 1 });
      return;
    }
    if (bucket.count >= limit) {
      throw new DomainError("RATE_LIMITED", "Too many attempts. Wait before trying again.");
    }
    bucket.count += 1;
  };
}
