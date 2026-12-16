/**
 * New figure for "TTL jitter: avoid making many keys expire together": the
 * section's million entries written together, with TTLs chosen at or below
 * its 60 s limit. The jitter range is the reader's control (illustrative).
 */
import type { JitterSim } from "../../schema";

const spec: JitterSim = {
  id: "caching-and-cdn/new-ttl-jitter",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "jitter",
  title: "A million keys, one TTL: when do they expire?",
  source: { kind: "new", heading: "TTL jitter: avoid making many keys expire together", placement: "end-of-section" },
  keys: 1_000_000,
  maxTtlS: 60,
  jitter0: 0,
  maxJitter: 30,
  caption:
    "A warm-up job that inserts a million entries at the same time with the same TTL makes them all expire together. A slightly different TTL for each one spreads the refresh load over time.",
  note: "Jitter is not permission to violate a freshness limit: with a 60 s maximum TTL, each TTL here is chosen at random at or below 60 s, and the jitter range is illustrative. Jitter spreads different keys; it does not stop all readers of one key from missing together.",
};

export default spec;
