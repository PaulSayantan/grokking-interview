/**
 * New figure for "Combine protections by failure type": the section's
 * stampede example (1,000 reads/s, a 200 ms rebuild, about 200 concurrent
 * misses) against each protection it describes. Single-flight is local, so
 * 63 independent processes still make about 63 loads (the section's number).
 */
import type { StampedeSim } from "../../schema";

const spec: StampedeSim = {
  id: "caching-and-cdn/new-stampede",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "stampede",
  title: "One popular key expires: who rebuilds it?",
  source: { kind: "new", heading: "Combine protections by failure type", placement: "end-of-section" },
  rate: 1000,
  rebuildMs: 200,
  processes: 63,
  initial: "none",
  modes: [
    {
      id: "none",
      label: "No protection",
      caption: "Before the first rebuild finishes, about 1,000 × 0.2 = 200 requests arrive. Without coordination, all 200 can start the same expensive work.",
    },
    {
      id: "singleflight",
      label: "Single-flight",
      caption:
        "The first request performs the load and concurrent requests for the key wait and share its result. It is local: with 63 independent processes, there can still be roughly 63 loads.",
    },
    {
      id: "lock",
      label: "Per-key lock",
      caption: "The first miss acquires a short-lived distributed lock and only the holder loads the value. Others wait, retry with backoff, or serve a permitted stale copy.",
    },
    {
      id: "swr",
      label: "Stale-while-revalidate",
      caption: "An expired copy is served during a defined grace period while a background task refreshes it, so users get a fast answer instead of waiting for the load.",
    },
    {
      id: "xfetch",
      label: "Early recompute",
      caption:
        "Some reads refresh a still-valid entry as expiry approaches; with delta = 200 ms, beta = 1 and rand = 0.5 the head start is about 140 ms. It does not prove that exactly one reader will refresh.",
    },
  ],
  note: "Counts follow the section's descriptions of each protection. Waiting readers under a lock may instead retry or serve a permitted stale copy. Stale-while-revalidate needs an old copy (it does not help a cold cache), and its background refresh should be coalesced too.",
};

export default spec;
