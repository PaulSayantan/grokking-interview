/**
 * New figure for "Convert rate to capacity and concurrency": fleet size from
 * rate and Little's Law concurrency. Presets are the section's worked examples
 * (80,000 QPS → 62 + 1; 2 million per minute → 67 + 1; 100 and 400 in flight).
 */
import type { CapacitySim } from "../../schema";

const spec: CapacitySim = {
  id: "scalability-and-load-balancing/new-capacity-calculator",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "capacity",
  title: "Size the fleet, then check concurrency",
  source: { kind: "new", heading: "Convert rate to capacity and concurrency", placement: "end-of-section" },
  presets: [
    {
      id: "peak-80k",
      label: "80,000 QPS peak",
      peak: 80000,
      perServer: 2000,
      target: 0.65,
      spares: 1,
      caption:
        "A server measured at 2,000 QPS runs at a 65% target, giving 1,300 QPS per server under the linear estimate: 62 working servers, and provisioning 63 leaves 62 after one fails.",
    },
    {
      id: "rpm-2m",
      label: "2 million per minute",
      peak: 33333.3,
      perServer: 500,
      target: 1,
      spares: 1,
      caption:
        "Two million requests per minute is about 33,333.3 RPS. At 500 RPS per server, round up to 67 serving nodes and add one spare for 68.",
    },
  ],
  little: [
    {
      id: "w-50",
      label: "2,000/s at 50 ms",
      rps: 2000,
      latencyMs: 50,
      limit: 40,
      caption:
        "2,000 requests/s × 0.05 s = 100 requests in flight. If each instance safely handles 40 concurrent requests, that needs at least 3 instances before headroom and redundancy.",
    },
    {
      id: "w-200",
      label: "2,000/s at 200 ms",
      rps: 2000,
      latencyMs: 200,
      limit: 40,
      caption:
        "The same 2,000 RPS at 200 ms means 400 in flight and at least 10 instances under the same assumptions: rate alone can hide a resource limit.",
    },
  ],
  note: "The section's worked examples. Average concurrency is a starting point; use measured latency distributions and load tests to decide how much headroom meets the SLO.",
};

export default spec;
