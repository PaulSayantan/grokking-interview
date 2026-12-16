/**
 * Replaces the cache-aside flowchart (concepts.md "Choose who reads and writes
 * the cache"). Captions quote that section's cache-aside and read-through
 * sentences.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/35-cache-aside",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Cache-aside: the application fills the cache on a miss",
  source: { kind: "mermaid", hash: "51e4c2e14ff6dfaa", heading: "Choose who reads and writes the cache" },
  w: 452,
  h: 248,
  nodes: [
    { id: "app", x: 4, y: 8, w: 200, h: 56, lines: ["App checks cache", "for product 42"] },
    { id: "hit", x: 4, y: 96, w: 200, h: 48, shape: "decision", lines: ["Usable value?"] },
    { id: "ret", x: 4, y: 192, w: 200, h: 48, tone: "ok", lines: ["App returns the value"] },
    { id: "read", x: 264, y: 96, w: 184, h: 48, lines: ["App reads database"] },
    { id: "fill", x: 264, y: 192, w: 184, h: 48, lines: ["App fills cache"] },
  ],
  edges: [
    { from: "app", to: "hit" },
    { from: "hit", to: "ret", label: "Yes" },
    { from: "hit", to: "read", label: "No" },
    { from: "read", to: "fill" },
    { from: "fill", to: "ret" },
  ],
  // Phones: one column down the miss path; the Yes branch takes the right gutter.
  narrow: {
    w: 340,
    h: 380,
    nodes: {
      app: { x: 26, y: 6, w: 288, h: 56 },
      hit: { x: 26, y: 88, w: 288, h: 48 },
      read: { x: 26, y: 176, w: 288, h: 48 },
      fill: { x: 26, y: 250, w: 288, h: 48 },
      ret: { x: 26, y: 324, w: 288, h: 48 },
    },
    edges: [null, { fromSide: "r", toSide: "r" }, null, null, null],
  },
  initial: "miss",
  modes: [
    {
      id: "hit",
      group: "Path",
      label: "Hit",
      on: ["app", "hit", "ret"],
      edges: [0, 1],
      caption:
        "In cache-aside, the application checks the cache for the current catalog price of product 42. When the cached value is usable, the app returns it.",
    },
    {
      id: "miss",
      group: "Path",
      label: "Miss",
      on: ["app", "hit", "read", "fill", "ret"],
      edges: [0, 2, 3, 4],
      caption:
        "On a miss, the application reads the database, fills the cache, and returns the value. In read-through, a cache layer fetches and stores the missing value instead, so the same miss logic can serve several callers.",
    },
  ],
};

export default spec;
