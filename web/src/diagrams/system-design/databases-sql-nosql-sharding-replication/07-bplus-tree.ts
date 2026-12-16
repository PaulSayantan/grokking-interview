/**
 * Replaces the B+tree flowchart (concepts.md "B+tree: keep keys in searchable
 * order"). Modes follow the section's order-ID example: find 150, then the
 * range 150–220 along the linked leaves. Phones turn the tree on its side: the
 * leaves form a column on the right so each "Range scan continues" label sits
 * in the free space to the left of its link; root → higher-key branch takes the
 * left gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/07-bplus-tree",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Linked leaves make range scans efficient",
  source: { kind: "mermaid", hash: "2154912ee7c6d90b", heading: "B+tree: keep keys in searchable order" },
  w: 673,
  h: 240,
  nodes: [
    { id: "root", x: 311, y: 4, w: 170, h: 56, lines: ["Root", "choose a key interval"] },
    { id: "left", x: 123, y: 96, w: 150, h: 44, lines: ["Lower-key branch"] },
    { id: "right", x: 519, y: 96, w: 150, h: 44, lines: ["Higher-key branch"] },
    { id: "l1", x: 4, y: 180, w: 124, h: 56, lines: ["Leaf 1–100", "sorted entries"] },
    { id: "l2", x: 268, y: 180, w: 124, h: 56, lines: ["Leaf 101–200", "sorted entries"] },
    { id: "l3", x: 532, y: 180, w: 124, h: 56, lines: ["Leaf 201–300", "sorted entries"] },
  ],
  edges: [
    { from: "root", to: "left", d: "M311 32 H198 V94" },
    { from: "root", to: "right", d: "M481 32 H594 V94" },
    { from: "left", to: "l1", d: "M123 118 H66 V178" },
    { from: "left", to: "l2", d: "M273 118 H330 V178" },
    { from: "right", to: "l3", d: "M594 140 V178" },
    { from: "l1", to: "l2", label: "Range scan continues", d: "M128 208 H266", lx: 197, ly: 202 },
    { from: "l2", to: "l3", label: "Range scan continues", d: "M392 208 H530", lx: 461, ly: 202 },
  ],
  narrow: {
    w: 340,
    h: 334,
    nodes: {
      root: { x: 26, y: 4, w: 190, h: 48 },
      left: { x: 26, y: 88, w: 144, h: 44 },
      right: { x: 26, y: 280, w: 144, h: 44 },
      l1: { x: 192, y: 84, w: 122, h: 52 },
      l2: { x: 192, y: 180, w: 122, h: 52 },
      l3: { x: 192, y: 276, w: 122, h: 52 },
    },
    edges: [
      { d: "M98 52 V86" },
      { d: "M26 28 H12 V302 H24" },
      { d: "M170 110 H190" },
      { d: "M98 132 V206 H190" },
      { d: "M170 302 H190" },
      { d: "M253 136 V178", lx: 246, ly: 161, lanchor: "end" },
      { d: "M253 232 V274", lx: 246, ly: 257, lanchor: "end" },
    ],
  },
  initial: "tree",
  modes: [
    {
      id: "tree",
      group: "Look up",
      label: "Whole tree",
      on: ["root", "left", "right", "l1", "l2", "l3"],
      caption:
        "A B+tree stores sorted keys in a balanced tree. Internal pages guide the search; leaf pages contain entries and support ordered traversal.",
    },
    {
      id: "point",
      group: "Look up",
      label: "Find 150",
      on: ["root", "left", "l2"],
      caption: "To find order ID 150, follow the branch for 101–200: the root chooses the lower-key branch, which leads to that leaf.",
    },
    {
      id: "range",
      group: "Look up",
      label: "Range 150–220",
      on: ["root", "left", "l2", "l3"],
      caption: "For the range 150–220, find 150 first, then walk the linked leaves until 220. The sorted order makes that continuation cheap.",
    },
  ],
};

export default spec;
