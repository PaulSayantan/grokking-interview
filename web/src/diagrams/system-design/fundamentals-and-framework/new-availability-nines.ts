/**
 * New figure for "Availability nines and downtime math". Downtime values are
 * the appendix table's ("Availability composition and dependency math"); the
 * worked examples and formulas are that section's.
 */
import type { NinesSpec } from "../../schema";

const spec: NinesSpec = {
  id: "fundamentals-and-framework/new-availability-nines",
  topic: "fundamentals-and-framework",
  family: "nines",
  title: "Nines, downtime, and what dependencies do to them",
  source: { kind: "new", heading: "Availability nines and downtime math", placement: "end-of-section" },
  rows: [
    { a: 0.99, label: "99%", year: "3.65 days", month: "7.2 hours", day: "14.4 min" },
    { a: 0.999, label: "99.9%", year: "about 8.76 hours", month: "43.2 min", day: "1.44 min" },
    { a: 0.9999, label: "99.99%", year: "about 52.6 min", month: "4.32 min", day: "about 8.6 s" },
    { a: 0.99999, label: "99.999%", year: "about 5.26 min", month: "about 25.9 s", day: "about 0.86 s" },
    { a: 0.999999, label: "99.9999%", year: "about 31.5 s", month: "about 2.59 s", day: "about 86 ms" },
  ],
  initial: 1,
  choices: [0.99, 0.999, 0.9995, 0.9999, 0.99999],
  examples: [
    {
      id: "series-3",
      label: "3 × 99.9% in series",
      kind: "series",
      n: 3,
      a: 0.999,
      caption:
        "Three independent services at 99.9% compose to about 99.70% when every request needs all three. Every required synchronous dependency lowers the ceiling.",
    },
    {
      id: "parallel-2",
      label: "2 × 99% in parallel",
      kind: "parallel",
      n: 2,
      a: 0.99,
      caption:
        "Two independent 99% replicas both fail with probability 0.01 × 0.01, so the pair reaches 99.99%. The gain depends on independence and a working failover path.",
    },
    {
      id: "series-5",
      label: "5 × 99.95% in series",
      kind: "series",
      n: 5,
      a: 0.9995,
      caption:
        "A chain of five independent 99.95% components reaches about 99.75%: it loses about a quarter percentage point although each component looks strong.",
    },
  ],
  note: "Replicas help only as far as their failures are independent: two replicas in one availability zone can fail together.",
};

export default spec;
