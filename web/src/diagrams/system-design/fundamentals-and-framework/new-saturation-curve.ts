/**
 * New figure for "Latency versus throughput". The curve, multipliers, planning
 * band and Little's Law example come from the appendix section "Queueing,
 * saturation, and Little's Law".
 */
import type { SaturationSpec } from "../../schema";

const spec: SaturationSpec = {
  id: "fundamentals-and-framework/new-saturation-curve",
  topic: "fundamentals-and-framework",
  family: "saturation",
  title: "Why latency bends as utilization rises",
  source: { kind: "new", heading: "Latency versus throughput", placement: "end-of-section" },
  markers: [
    { rho: 0.5, mult: 2 },
    { rho: 0.8, mult: 5 },
    { rho: 0.9, mult: 10 },
    { rho: 0.99, mult: 100 },
  ],
  band: [0.6, 0.7],
  initial: 0.8,
  little: { throughput: 2000, latencyMs: 50 },
  captions: {
    curve:
      "In the idealized single-server queue, mean response time grows as 1 / (1 − ρ): fewer idle intervals remain as the server fills, so incoming work waits longer.",
    band:
      "A 60% to 70% capacity target is only a planning assumption that leaves room for bursts and failures; set the production limit from load tests and SLOs.",
    little:
      "Little's Law: in a stable system, the average work in flight equals throughput times latency. Know any two and the third follows.",
  },
};

export default spec;
