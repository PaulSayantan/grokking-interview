/**
 * New figure for "TrueTime: reason about clock uncertainty": the section's
 * invented interval (true time between 100 and 110 ms, a reading of 105 ± 5)
 * with 110 ms as the candidate commit timestamp. Advance the clock to see
 * when the timestamp is definitely in the past and the commit may be
 * acknowledged; widen the uncertainty to see the wait grow.
 */
import type { TrueTimeSim } from "../../schema";

const spec: TrueTimeSim = {
  id: "databases-sql-nosql-sharding-replication/new-truetime",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "truetime",
  title: "Commit-wait: outwait the clock uncertainty",
  source: { kind: "new", heading: "TrueTime: reason about clock uncertainty", placement: "end-of-section" },
  t0: 105,
  eps0: 5,
  maxEps: 10,
  maxT: 130,
  captions: {
    wait: "Before acknowledging, true time must be definitely beyond the chosen commit timestamp. Until the interval's earliest bound passes it, the commit waits.",
    safe: "True time is now definitely beyond the chosen timestamp, so the commit can be acknowledged. The actual protocol also needs replication and concurrency control to enforce real-time transaction order.",
  },
  note: "An invented clock interval, as in the section: true time between 100 and 110 ms, with 110 ms as the candidate commit timestamp. Real transaction constraints can require a later one, and the wait may overlap other work; a few milliseconds is an illustrative case, not a fixed charge on every operation.",
};

export default spec;
