/**
 * Replaces the vector-clock flowchart (concepts.md "Vector clocks: detecting
 * the conflict"). Three steps: the two concurrent cart writes, the comparison,
 * and keeping both versions. Captions quote the two paragraphs before the
 * figure; the [A:2, B:1] versus [A:1, B:1] paragraph right after it is left to
 * the page (the controller's `vclock` sim compares any two vectors). The figure
 * is narrower than a phone, so the phone layout is the same, centred.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/10-vector-clock-siblings",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "Vector clocks: neither version dominates, so keep both",
  source: { kind: "mermaid", hash: "8ddc0d9e76732b88", heading: "Vector clocks: detecting the conflict" },
  w: 320,
  h: 376,
  nodes: [
    { id: "z", x: 90, y: 6, w: 140, h: 44, shape: "pill", lines: ["Start at A:0, B:0"] },
    { id: "a", x: 24, y: 80, w: 116, h: 56, lines: ["A adds book", "with A:1, B:0"] },
    { id: "b", x: 180, y: 80, w: 116, h: 56, lines: ["B adds lamp", "with A:0, B:1"] },
    { id: "m", x: 76, y: 166, w: 168, h: 44, lines: ["Compare both vectors"] },
    { id: "t", x: 78, y: 240, w: 164, h: 56, lines: ["Each vector is ahead", "in one entry"] },
    { id: "k", x: 44, y: 326, w: 232, h: 44, tone: "ok", lines: ["Keep both concurrent versions"] },
  ],
  edges: [
    { from: "z", to: "a", d: "M115 50 V78" },
    { from: "z", to: "b", d: "M205 50 V78" },
    { from: "a", to: "m", d: "M115 136 V164" },
    { from: "b", to: "m", d: "M205 136 V164" },
    { from: "m", to: "t" },
    { from: "t", to: "k" },
  ],
  narrow: {
    w: 340,
    h: 376,
    nodes: {
      z: { x: 100, y: 6, w: 140, h: 44 },
      a: { x: 34, y: 80, w: 116, h: 56 },
      b: { x: 190, y: 80, w: 116, h: 56 },
      m: { x: 86, y: 166, w: 168, h: 44 },
      t: { x: 88, y: 240, w: 164, h: 56 },
      k: { x: 54, y: 326, w: 232, h: 44 },
    },
    edges: [{ d: "M125 50 V78" }, { d: "M215 50 V78" }, { d: "M125 136 V164" }, { d: "M215 136 V164" }, null, null],
  },
  initial: "keep",
  modes: [
    {
      id: "write",
      group: "Step",
      label: "Concurrent writes",
      on: ["z", "a", "b"],
      caption:
        "The two replicas start with [A:0, B:0]. A accepts “add book” and increments A; B accepts “add lamp” without seeing A's update and increments B.",
    },
    {
      id: "compare",
      group: "Step",
      label: "Compare",
      on: ["z", "a", "b", "m", "t"],
      caption:
        "A vector dominates another when every entry is at least as large and at least one is larger. A's version is ahead on A's entry and B's is ahead on B's entry, so neither dominates.",
    },
    {
      id: "keep",
      group: "Step",
      label: "Keep both",
      on: ["z", "a", "b", "m", "t", "k"],
      caption: "The store can keep both versions as siblings so an application or merge function can reconcile them.",
    },
  ],
};

export default spec;
