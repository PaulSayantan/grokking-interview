/**
 * New figure for "What it costs: one leader and odd cluster sizes": the
 * section's majority table (3→2/1, 4→3/1, 5→3/2, 6→4/2) as a partition you can
 * move. Presets are the section's examples; free splits and 7 voters use the
 * same formulas and are illustrative.
 */
import type { MajoritySim } from "../../schema";

const spec: MajoritySim = {
  id: "cap-theorem-and-consistency/new-majority",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "majority",
  title: "Which side of a partition can still decide?",
  source: { kind: "new", heading: "What it costs: one leader and odd cluster sizes", placement: "end-of-section" },
  minN: 3,
  maxN: 7,
  presets: [
    { id: "three", label: "3 split 2–1", n: 3, side: 2, caption: "Three voters need two, so the group can lose one and still make progress." },
    { id: "four", label: "4 split 2–2", n: 4, side: 2, caption: "A four-node cluster split two and two has no majority." },
    { id: "five", label: "5 split 3–2", n: 5, side: 3, caption: "A five-node cluster can make progress with three nodes." },
    {
      id: "six",
      label: "6 split 4–2",
      n: 6,
      side: 4,
      caption: "A sixth node raises the required majority to four and costs another server, while the group still tolerates two failures.",
    },
  ],
  note: "Majority is ⌊N/2⌋ + 1 and tolerance ⌊(N − 1)/2⌋, as the section states. The four presets are the section's examples; other splits and 7 voters are illustrative.",
};

export default spec;
