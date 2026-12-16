/**
 * New figure for "Calculate what the hit ratio buys": the section's average-
 * latency model with its two worked examples as presets (95% and 99% hits at
 * 1 ms / 50 ms). Sliders let the reader try other values; the split bar
 * shows how much of the mean the misses cause.
 */
import type { HitRatioSim } from "../../schema";

const spec: HitRatioSim = {
  id: "caching-and-cdn/new-hit-ratio",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "hitratio",
  title: "What the hit ratio buys",
  source: { kind: "new", heading: "Calculate what the hit ratio buys", placement: "end-of-section" },
  presets: [
    {
      id: "p95",
      label: "95% hits",
      h: 0.95,
      hitMs: 1,
      missMs: 50,
      caption:
        "With h = 0.95, L_hit = 1 ms and L_miss = 50 ms, the average is 3.45 ms. The 5% of requests that miss contribute 2.5 ms of it: a small fraction of slow requests can dominate the average.",
    },
    {
      id: "p99",
      label: "99% hits",
      h: 0.99,
      hitMs: 1,
      missMs: 50,
      caption:
        "Raise the hit ratio to 99% with the same path latencies and the average falls to 1.49 ms. Each added percentage point saves 0.49 ms in this model.",
    },
  ],
  note: "This formula describes the mean, not p99: if enough requests still take the slow path, tail latency can stay high while the average looks excellent. L_miss must include the cache lookup and the backend work on the miss path.",
};

export default spec;
