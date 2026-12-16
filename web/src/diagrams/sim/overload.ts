/**
 * Overload arithmetic (topic 2, "Backpressure and load shedding"): with
 * arrivals above capacity and nothing rejected, the backlog grows by
 * (arrivals − capacity) every second; admission control admits up to capacity
 * and rejects the rest. Token bucket: capacity `size`, refilled at `rate`/s,
 * one token per accepted request. Pure: shared by renderer and client.
 */
export function backlog(arrivals: number, capacity: number, seconds: number): number {
  return Math.max(0, arrivals - capacity) * seconds;
}

export function admitted(arrivals: number, capacity: number): { admit: number; reject: number } {
  const admit = Math.min(arrivals, capacity);
  return { admit, reject: arrivals - admit };
}

/** A back-to-back burst of `n` requests against a full bucket vs a strict per-second quota. */
export function burst(n: number, size: number, rate: number): { bucket: number; quota: number } {
  return { bucket: Math.min(n, size), quota: Math.min(n, rate) };
}
