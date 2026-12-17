/**
 * New figure for "Vector clocks: detecting the conflict": compare two
 * versions entry by entry. Presets are the section's cart siblings
 * ([A:1, B:0] vs [A:0, B:1]) and the ordered pair ([A:2, B:1] vs [A:1, B:1]).
 */
import type { VClockSim } from "../../schema";

const spec: VClockSim = {
  id: "cap-theorem-and-consistency/new-vclock",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "vclock",
  title: "Ordered or concurrent?",
  source: { kind: "new", heading: "Vector clocks: detecting the conflict", placement: "end-of-section" },
  writers: ["A", "B"],
  max: 3,
  presets: [
    {
      id: "cart",
      label: "Book vs lamp",
      a: [1, 0],
      b: [0, 1],
      caption: "A's version is ahead on A's entry and B's is ahead on B's entry. Neither dominates, so the store keeps both as siblings.",
    },
    {
      id: "ordered",
      label: "[A:2, B:1] vs [A:1, B:1]",
      a: [2, 1],
      b: [1, 1],
      caption: "The first has the same B entry and a larger A entry. It dominates the second, so they are ordered.",
    },
  ],
  captions: {
    equal: "Identical vectors describe the same version, so there is nothing to reconcile.",
    dominates: "A vector dominates another when every entry is at least as large and at least one is larger. A descendant dominates the version it incorporated.",
    dominated: "A vector dominates another when every entry is at least as large and at least one is larger. A descendant dominates the version it incorporated.",
    concurrent: "Neither vector dominates. The store can keep both versions as siblings so an application or merge function can reconcile them.",
  },
  note: "The two presets are the section's examples. Use − and + to edit either vector; entries run from 0 to 3 (illustrative).",
};

export default spec;
