/**
 * New figure for "Decide what work enters the fleet": one back-to-back burst
 * against a full token bucket (150 tokens, 100 per second) and against a
 * strict 100-per-second quota, the section's own example.
 */
import type { BucketSim } from "../../schema";

const spec: BucketSim = {
  id: "scalability-and-load-balancing/new-token-bucket",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "bucket",
  title: "One burst: token bucket versus a strict quota",
  source: { kind: "new", heading: "Decide what work enters the fleet", placement: "end-of-section" },
  size: 150,
  rate: 100,
  burst0: 150,
  maxBurst: 300,
  caption:
    "A bucket with room for 150 tokens and a refill rate of 100 per second can accept 150 requests back-to-back when full, then sustains 100 per second. A strict 100-per-second quota with no saved allowance can reject part of the same burst.",
  note: "The section's example values. The slider sends one back-to-back burst against a full bucket; each accepted request spends one token.",
};

export default spec;
