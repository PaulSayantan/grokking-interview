/**
 * Replaces the CDC fan-out flowchart (concepts.md "Keeping derived stores in
 * step"). One committed change feeds four consumers; a single mode, since the
 * diagram has no alternative paths.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/50-cdc-fanout",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "CDC fans one committed change out to derived stores",
  source: { kind: "mermaid", hash: "980adc93af9af20f", heading: "Keeping derived stores in step" },
  w: 690,
  h: 234,
  nodes: [
    { id: "db", x: 225, y: 6, w: 240, h: 52, shape: "store", lines: ["Product update", "commits in the database"] },
    { id: "cdc", x: 245, y: 86, w: 200, h: 52, lines: ["CDC", "publishes the change"] },
    { id: "search", x: 12, y: 176, w: 150, h: 52, lines: ["Search index", "updates"] },
    { id: "cache", x: 184, y: 176, w: 150, h: 52, lines: ["Cache invalidates", "product key"] },
    { id: "analytics", x: 356, y: 176, w: 150, h: 52, lines: ["Analytics", "consumes the event"] },
    { id: "read", x: 528, y: 176, w: 150, h: 52, lines: ["Read model", "updates"] },
  ],
  edges: [
    { from: "db", to: "cdc" },
    { from: "cdc", to: "search", fromSide: "b", toSide: "t" },
    { from: "cdc", to: "cache", fromSide: "b", toSide: "t" },
    { from: "cdc", to: "analytics", fromSide: "b", toSide: "t" },
    { from: "cdc", to: "read", fromSide: "b", toSide: "t" },
  ],
  // Phones: consumers in a two-by-two grid; the trunk runs down the middle gap.
  narrow: {
    w: 340,
    h: 314,
    nodes: {
      db: { x: 26, y: 4, w: 288, h: 52 },
      cdc: { x: 26, y: 80, w: 288, h: 52 },
      search: { x: 14, y: 168, w: 144, h: 52 },
      cache: { x: 182, y: 168, w: 144, h: 52 },
      analytics: { x: 14, y: 256, w: 144, h: 52 },
      read: { x: 182, y: 256, w: 144, h: 52 },
    },
    edges: [
      null,
      { d: "M170 132 V150 H86 V166" },
      { d: "M170 132 V150 H254 V166" },
      { d: "M170 132 V238 H86 V254" },
      { d: "M170 132 V238 H254 V254" },
    ],
  },
  modes: [
    {
      id: "all",
      label: "Fan-out",
      on: ["db", "cdc", "search", "cache", "analytics", "read"],
      caption:
        "CDC reads committed changes, often from the database transaction log, and each downstream consumer processes the relevant events. A CDC pipeline can lag or deliver a change more than once, so consumers should be idempotent.",
    },
  ],
};

export default spec;
