/**
 * Replaces the consistency-spectrum flowchart (concepts.md "Strong versus
 * eventual consistency spectrum"). The top row is the solid ordering chain,
 * strongest first; eventual consistency sits on the bottom row and reaches
 * session ordering through the source's dashed "Can also offer" edge. There
 * are no paths or branches to choose, so it is one static mode. The caption
 * comes from the two paragraphs above the figure; the solid-versus-dashed
 * paragraph right after it is left to the page.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/03-consistency-spectrum",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "Ordering guarantees and convergence are separate promises",
  source: { kind: "mermaid", hash: "b8d4e30e20fcea90", heading: "Strong versus eventual consistency spectrum" },
  w: 630,
  h: 158,
  nodes: [
    { id: "l", x: 4, y: 6, w: 182, h: 56, lines: ["Linearizability", "respects real-time order"] },
    { id: "s", x: 216, y: 6, w: 178, h: 56, lines: ["Sequential consistency", "agrees on one order"] },
    { id: "c", x: 424, y: 6, w: 202, h: 56, lines: ["Causal consistency", "orders dependent operations"] },
    { id: "g", x: 427, y: 96, w: 196, h: 56, lines: ["Session ordering", "protects one client's view"] },
    { id: "e", x: 4, y: 96, w: 166, h: 56, lines: ["Eventual consistency", "promises convergence"] },
  ],
  edges: [
    { from: "l", to: "s", d: "M186 34 H214" },
    { from: "s", to: "c", d: "M394 34 H422" },
    { from: "c", to: "g", dashed: true, d: "M525 62 V94" },
    { from: "e", to: "g", label: "Can also offer", dashed: true, d: "M170 124 H425", lx: 297, ly: 118 },
  ],
  // Phones: one centred column; eventual consistency sits under session ordering and points up into it.
  narrow: {
    w: 340,
    h: 410,
    nodes: {
      l: { x: 79, y: 6, w: 182, h: 56 },
      s: { x: 81, y: 88, w: 178, h: 56 },
      c: { x: 69, y: 170, w: 202, h: 56 },
      g: { x: 72, y: 252, w: 196, h: 56 },
      e: { x: 87, y: 348, w: 166, h: 56 },
    },
    edges: [
      { d: "M170 62 V86" },
      { d: "M170 144 V168" },
      { d: "M170 226 V250" },
      { d: "M170 348 V310", lx: 177, ly: 333, lanchor: "start" },
    ],
  },
  modes: [
    {
      id: "spectrum",
      label: "Spectrum",
      on: ["l", "s", "c", "g", "e"],
      caption:
        "At the stronger end, linearizability gives clients one order of operations that agrees with real time. With eventual consistency, replicas can answer differently while updates are propagating, and the copies converge once updates stop and are reconciled.",
    },
  ],
};

export default spec;
