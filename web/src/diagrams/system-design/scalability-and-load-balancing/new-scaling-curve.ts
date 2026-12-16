/**
 * New figure for "Why adding servers can make things worse": Amdahl and USL
 * capacity against server count. Every coefficient, value and the 61.5 target
 * come from that section and "How Amdahl's Law affects server capacity".
 */
import type { ScalingSim } from "../../schema";

const spec: ScalingSim = {
  id: "scalability-and-load-balancing/new-scaling-curve",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "scaling",
  title: "Adding servers: linear, Amdahl and USL",
  source: { kind: "new", heading: "Why adding servers can make things worse", placement: "end-of-section" },
  maxN: 400,
  n0: 63,
  yMax: 140,
  initial: "amdahl",
  models: [
    {
      id: "linear",
      label: "Linear",
      model: { kind: "linear" },
      caption: "Linear scaling assumes each new server adds the same useful capacity: N servers give N times the capacity.",
    },
    {
      id: "amdahl",
      label: "5% serial (Amdahl)",
      model: { kind: "amdahl", s: 0.05 },
      caption:
        "A 5% serial fraction caps ideal speedup at 20×: 40 servers give about 13.6 server-equivalents, 63 about 15.4, and 400 about 19.1.",
    },
    {
      id: "usl-a",
      label: "USL α=0.005 β=0.000001",
      model: { kind: "usl", alpha: 0.005, beta: 0.000001 },
      caption:
        "Under these fitted values, 63 nodes deliver about 48 server-equivalents, and it takes about 90 servers to reach the 61.5 the running example needs.",
    },
    {
      id: "usl-b",
      label: "USL α=0.01 β=0.00001",
      model: { kind: "usl", alpha: 0.01, beta: 0.00001 },
      caption:
        "This curve peaks near 315 nodes at about 61.4 server-equivalents, so the fitted system never reaches the 61.5 needed: added nodes increase coordination faster than useful work.",
    },
  ],
  target: { value: 61.5, label: "61.5 needed · 80,000 QPS at 1,300 per server" },
  perEquivalent: 1300,
  note: "Illustrative coefficients from the section. Real coefficients come from fitted load-test results for one service and workload; measure throughput under representative load before sizing a fleet.",
};

export default spec;
