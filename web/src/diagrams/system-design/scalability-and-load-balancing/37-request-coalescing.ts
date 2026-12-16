/**
 * Replaces the single-flight coalescing flowchart (concepts.md "Keep
 * simultaneous misses from overwhelming the origin"). Captions quote that
 * section's stampede and coalescing sentences, including the per-PoP scope.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/37-request-coalescing",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Simultaneous misses share one fill",
  source: { kind: "mermaid", hash: "877f5d1e69b1e68a", heading: "Keep simultaneous misses from overwhelming the origin" },
  w: 690,
  h: 192,
  nodes: [
    { id: "va", x: 4, y: 8, w: 120, h: 44, shape: "pill", lines: ["Viewer A"] },
    { id: "vb", x: 4, y: 74, w: 120, h: 44, shape: "pill", lines: ["Viewer B"] },
    { id: "vc", x: 4, y: 140, w: 120, h: 44, shape: "pill", lines: ["Viewer C"] },
    { id: "c", x: 170, y: 68, w: 180, h: 56, lines: ["One fill for", "segment 42"] },
    { id: "o", x: 520, y: 68, w: 166, h: 56, shape: "store", lines: ["Origin"] },
  ],
  edges: [
    { from: "va", to: "c", tf: 0.25 },
    { from: "vb", to: "c" },
    { from: "vc", to: "c", tf: 0.75 },
    { from: "c", to: "o", label: "One upstream fetch" },
    // The shared result returns under the request line, with its label below it.
    { from: "o", to: "c", label: "Result shared by all waiters", d: "M603 124 V150 H260 V126", lx: 431, ly: 164 },
  ],
  // Phones: the three viewers in a row above the fill; the origin beside it.
  narrow: {
    w: 340,
    h: 190,
    nodes: {
      va: { x: 6, y: 6, w: 96, h: 44 },
      vb: { x: 122, y: 6, w: 96, h: 44 },
      vc: { x: 238, y: 6, w: 96, h: 44 },
      c: { x: 6, y: 90, w: 130, h: 56 },
      o: { x: 262, y: 90, w: 72, h: 56 },
    },
    edges: [
      { fromSide: "b", toSide: "t", tf: 0.3692 },
      { d: "M170 50 V64 H86 V88" },
      { d: "M286 50 V78 H118 V88" },
      { fromSide: "r", toSide: "l" },
      { d: "M298 146 V168 H71 V148", lx: 184, ly: 182 },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "All",
      on: ["va", "vb", "vc", "c", "o"],
      caption:
        "If a popular entry expires just as thousands of requests arrive, each miss may try to refill it: a cache stampede. With single-flight request coalescing, one request loads the missing key and the other callers share the result.",
    },
    {
      id: "join",
      group: "Walk",
      label: "Misses join",
      on: ["va", "vb", "vc", "c"],
      edges: [0, 1, 2],
      caption: "Viewers A, B, and C all miss on segment 42 at once. Instead of each refilling it, they wait on one fill.",
    },
    {
      id: "fetch",
      group: "Walk",
      label: "One fetch",
      on: ["c", "o"],
      edges: [3],
      caption: "One request loads the missing key, so the origin sees one upstream fetch.",
    },
    {
      id: "share",
      group: "Walk",
      label: "Shared result",
      on: ["va", "vb", "vc", "c", "o"],
      edges: [4],
      caption:
        "The result is shared by all waiters. The protection applies within the scope of the coalescer: with one coalescer per PoP, several PoPs can still fetch at once.",
    },
  ],
};

export default spec;
