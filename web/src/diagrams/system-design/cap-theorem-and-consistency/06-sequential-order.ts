/**
 * Replaces the P1 / P2 ordering flowchart (concepts.md "Sequential
 * consistency and the model hierarchy"). The wall-clock fact feeds the
 * linearizable log (one outcome) and the sequentially consistent log (two
 * outcomes, both readers agreeing). Captions use the Alice and Bob paragraph
 * above the figure and the section's real-time-order definition; the order
 * table right after the figure is left to the page. Phones: the linearizable
 * log sits left, and the edge to the sequential log drops past its right side.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/06-sequential-order",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "Sequential consistency can put Bob before Alice",
  source: { kind: "mermaid", hash: "2621ccdda1dcce44", heading: "Sequential consistency and the model hierarchy" },
  w: 471,
  h: 240,
  nodes: [
    { id: "real", x: 4, y: 6, w: 214, h: 56, shape: "pill", lines: ["Wall clock", "P1 completes before P2 starts"] },
    { id: "lin", x: 46, y: 92, w: 130, h: 56, lines: ["Linearizable log", "P1 then P2"] },
    {
      id: "seq",
      x: 206,
      y: 92,
      w: 216,
      h: 56,
      shape: "decision",
      lines: ["Sequentially consistent log", "for reads that see both posts"],
    },
    { id: "p1", x: 161, y: 178, w: 140, h: 56, lines: ["Both readers see", "P1 then P2"] },
    { id: "p2", x: 327, y: 178, w: 140, h: 56, lines: ["Both readers see", "P2 then P1"] },
  ],
  edges: [
    { from: "real", to: "lin", d: "M111 62 V90" },
    { from: "real", to: "seq", d: "M218 34 H314 V90" },
    { from: "seq", to: "p1", d: "M231 148 V176" },
    { from: "seq", to: "p2", d: "M397 148 V176" },
  ],
  narrow: {
    w: 340,
    h: 314,
    nodes: {
      real: { x: 63, y: 6, w: 214, h: 56 },
      lin: { x: 26, y: 88, w: 130, h: 56 },
      seq: { x: 62, y: 170, w: 216, h: 56 },
      p1: { x: 19, y: 252, w: 140, h: 56 },
      p2: { x: 181, y: 252, w: 140, h: 56 },
    },
    edges: [
      { d: "M91 62 V86" },
      // Drops past the right of the linearizable log, so no gutter is needed.
      { d: "M250 62 V168" },
      { d: "M89 226 V250" },
      { d: "M251 226 V250" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Model",
      label: "Both models",
      on: ["real", "lin", "seq", "p1", "p2"],
      caption:
        "Alice's append of P1 is acknowledged at t=1, and Bob starts appending P2 at t=2 with no dependency on her post. Two readers later fetch the feed, and both see both posts.",
    },
    {
      id: "lin",
      group: "Model",
      label: "Linearizable",
      on: ["real", "lin"],
      caption:
        "Real-time order means that if A finishes before B starts, A must appear first. P1 finished before P2 began, so the linearizable log is P1 then P2.",
    },
    {
      id: "seq",
      group: "Model",
      label: "Sequential",
      on: ["real", "seq", "p1", "p2"],
      caption:
        "Under sequential consistency, every client's observations must fit the same ordering, and that ordering must preserve each client's own program order. It can put Bob before Alice.",
    },
  ],
  text: [
    "Wall clock: P1 completes before P2 starts → Linearizable log: P1 then P2",
    "Wall clock: P1 completes before P2 starts → Sequentially consistent log, for reads that see both posts",
    "Sequentially consistent log → Both readers see P1 then P2",
    "Sequentially consistent log → Both readers see P2 then P1",
  ],
};

export default spec;
