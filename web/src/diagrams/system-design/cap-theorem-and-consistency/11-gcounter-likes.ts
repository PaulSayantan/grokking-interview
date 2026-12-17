/**
 * Replaces the G-Counter flowchart (concepts.md "Counters: G-Counter and
 * PN-Counter"). Three steps: the two regional states, the per-entry maximum,
 * and the displayed sum. Captions use the section's G-Counter paragraph and
 * the five-and-three likes example that opens "CRDT types in depth"; the
 * repeated-[5,0] / PN-Counter paragraph right after the figure is left to the
 * page (the controller's `gcounter` sim covers it). The figure is narrower than
 * a phone, so the phone layout is the same, centred.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/11-gcounter-likes",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "A G-Counter keeps both regions' likes: 5 + 3 = 8",
  source: { kind: "mermaid", hash: "10b0ee154aed9a24", heading: "Counters: G-Counter and PN-Counter" },
  w: 320,
  h: 302,
  nodes: [
    { id: "a", x: 24, y: 6, w: 124, h: 56, lines: ["Region A state", "A=5, B=0"] },
    { id: "b", x: 172, y: 6, w: 124, h: 56, lines: ["Region B state", "A=0, B=3"] },
    { id: "m", x: 92, y: 92, w: 136, h: 56, lines: ["Take the maximum", "in each entry"] },
    { id: "v", x: 93, y: 178, w: 134, h: 44, lines: ["Merged A=5, B=3"] },
    { id: "r", x: 93, y: 252, w: 134, h: 44, tone: "ok", lines: ["Display 5 + 3 = 8"] },
  ],
  edges: [
    { from: "a", to: "m", d: "M120 62 V90" },
    { from: "b", to: "m", d: "M200 62 V90" },
    { from: "m", to: "v" },
    { from: "v", to: "r" },
  ],
  narrow: {
    w: 340,
    h: 302,
    nodes: {
      a: { x: 34, y: 6, w: 124, h: 56 },
      b: { x: 182, y: 6, w: 124, h: 56 },
      m: { x: 102, y: 92, w: 136, h: 56 },
      v: { x: 103, y: 178, w: 134, h: 44 },
      r: { x: 103, y: 252, w: 134, h: 44 },
    },
    edges: [{ d: "M130 62 V90" }, { d: "M210 62 V90" }, null, null],
  },
  initial: "display",
  modes: [
    {
      id: "regions",
      group: "Step",
      label: "Regions",
      on: ["a", "b"],
      caption:
        "A G-Counter stores one count per writer identity, and each replica increments its own entry. Region A records five likes and region B records three.",
    },
    {
      id: "merge",
      group: "Step",
      label: "Merge",
      on: ["a", "b", "m", "v"],
      caption: "Merge keeps the maximum of the two counts for each writer, so the merged state is A=5, B=3.",
    },
    {
      id: "display",
      group: "Step",
      label: "Display",
      on: ["a", "b", "m", "v", "r"],
      caption:
        "The value the application displays is the sum of all entries, 8. Had both regions stored one number and merged by taking the maximum, the result would be five, discarding three likes.",
    },
  ],
};

export default spec;
