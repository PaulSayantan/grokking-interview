/**
 * New figure for "Counters: G-Counter and PN-Counter": the section's likes
 * (A = 5, B = 3, merged [5,3] displays 8; redelivery keeps [5,3]; one number
 * per region keeps 5 and discards 3) and seats (10 seats, 8 sold in each region,
 * 10 − 8 − 8 = −6). The 5 / 5 escrow allocation is illustrative.
 */
import type { CounterSim } from "../../schema";

const spec: CounterSim = {
  id: "cap-theorem-and-consistency/new-gcounter",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "gcounter",
  title: "Merge counters without losing or inventing work",
  source: { kind: "new", heading: "Counters: G-Counter and PN-Counter", placement: "end-of-section" },
  regions: ["A", "B"],
  likes0: [5, 3],
  maxLikes: 9,
  seats: 10,
  sold0: [8, 8],
  escrowA: 5,
  captions: {
    merge: "A G-Counter stores one count per writer identity. Merge keeps the maximum for each writer, and the displayed value is the sum of all entries.",
    repeat: "Merging the same state twice has the same effect as merging it once, so a redelivered state cannot inflate the count.",
    naive: "A useful merge rule has to know which parts of the two values represent distinct work. A single number per region does not.",
    pn: "A PN-Counter keeps one G-Counter for increments and one for decrements, and it allows the total to go negative.",
    escrow: "An escrow counter prevents a region from spending more units than it owns. Rebalancing allocations can require communication.",
  },
  note: "Five and three likes, and 10 seats with 8 sold in each region during a partition, are the section's examples. The 5 / 5 escrow split is illustrative.",
};

export default spec;
