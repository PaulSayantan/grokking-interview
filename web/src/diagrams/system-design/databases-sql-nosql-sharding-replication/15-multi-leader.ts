/**
 * Replaces the multi-leader flowchart (concepts.md "Multiple leaders: accept
 * writes near several locations"). Each region writes to its own leader, and
 * the two "Replicate changes" edges run as a pair between the leaders, one
 * each way. Captions come from the section's opening and its "Front door" /
 * "Reception" example; phones turn the pair vertical.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/15-multi-leader",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Two leaders accept writes near their users",
  source: { kind: "mermaid", hash: "50df0a90db9e070c", heading: "Multiple leaders: accept writes near several locations" },
  w: 676,
  h: 72,
  nodes: [
    { id: "ua", x: 4, y: 14, w: 132, h: 44, shape: "pill", lines: ["User in region A"] },
    { id: "la", x: 172, y: 8, w: 100, h: 56, lines: ["Leader A"] },
    { id: "lb", x: 404, y: 8, w: 100, h: 56, lines: ["Leader B"] },
    { id: "ub", x: 540, y: 14, w: 132, h: 44, shape: "pill", lines: ["User in region B"] },
  ],
  edges: [
    { from: "ua", to: "la", d: "M136 36 H170" },
    { from: "ub", to: "lb", d: "M540 36 H506" },
    { from: "la", to: "lb", label: "Replicate changes", d: "M272 26 H402", lx: 338, ly: 20 },
    { from: "lb", to: "la", label: "Replicate changes", d: "M404 46 H274", lx: 338, ly: 60 },
  ],
  // Phones: region A on top, region B at the bottom; the replication pair runs down and up.
  narrow: {
    w: 340,
    h: 344,
    nodes: {
      ua: { x: 104, y: 4, w: 132, h: 44 },
      la: { x: 120, y: 76, w: 100, h: 52 },
      lb: { x: 120, y: 216, w: 100, h: 52 },
      ub: { x: 104, y: 296, w: 132, h: 44 },
    },
    edges: [
      { d: "M170 48 V74" },
      { d: "M170 296 V270" },
      { d: "M150 128 V214", lx: 143, ly: 175, lanchor: "end" },
      { d: "M190 216 V130", lx: 197, ly: 175, lanchor: "start" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "a",
      group: "Write",
      label: "Write in A",
      on: ["ua", "la", "lb"],
      edges: [0, 2],
      caption:
        "A user in Sydney writing to a leader in Virginia pays a long round trip. Here the user in region A writes to the closer Leader A, which replicates the change to Leader B.",
    },
    {
      id: "b",
      group: "Write",
      label: "Write in B",
      on: ["ub", "lb", "la"],
      edges: [1, 3],
      caption: "Leader B accepts writes in region B the same way and replicates them to Leader A.",
    },
    {
      id: "both",
      group: "Write",
      label: "Both regions",
      on: ["ua", "la", "lb", "ub"],
      caption:
        'Each leader accepts local writes and replicates them to the other. If Ana edits her delivery label to "Front door" in one region while a disconnected device changes it to "Reception" in another, both writes can succeed, and replication brings two conflicting edits together.',
    },
  ],
};

export default spec;
