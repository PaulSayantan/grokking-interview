/**
 * Replaces the CDC invalidation flowchart (concepts.md "Decide how long a copy
 * can be stale"). Captions quote that section's CDC paragraph. The retry back
 * edge runs through the channel between the two rows (wide) or the left
 * gutter (phones).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/36-cdc-invalidation",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "CDC invalidates the cached price after the commit",
  source: { kind: "mermaid", hash: "d12887b17b63f19a", heading: "Decide how long a copy can be stale" },
  w: 690,
  h: 276,
  nodes: [
    { id: "db", x: 4, y: 8, w: 200, h: 56, shape: "store", lines: ["Database commits", "price change"] },
    { id: "log", x: 236, y: 8, w: 190, h: 56, lines: ["CDC reads", "committed change"] },
    { id: "clear", x: 468, y: 8, w: 218, h: 56, lines: ["Consumer invalidates", "product 42"] },
    { id: "outcome", x: 468, y: 116, w: 218, h: 56, shape: "decision", lines: ["Invalidation", "succeeded?"] },
    { id: "retry", x: 236, y: 116, w: 190, h: 56, tone: "warn", lines: ["Retry or replay", "the change"] },
    { id: "next", x: 468, y: 212, w: 218, h: 56, tone: "ok", lines: ["Next miss fetches", "the price from the source"] },
  ],
  edges: [
    { from: "db", to: "log" },
    { from: "log", to: "clear" },
    { from: "clear", to: "outcome", fromSide: "b", toSide: "t", ff: 0.5 },
    { from: "outcome", to: "next", label: "Yes" },
    { from: "outcome", to: "retry", label: "No" },
    // Back to the consumer: up from Retry, along the channel between the rows, into Consumer's underside.
    { from: "retry", to: "clear", d: "M331 116 V90 H512 V66" },
  ],
  // Phones: one column; No takes the right gutter, the retry loop the left.
  narrow: {
    w: 340,
    h: 508,
    nodes: {
      db: { x: 26, y: 6, w: 288, h: 56 },
      log: { x: 26, y: 88, w: 288, h: 56 },
      clear: { x: 26, y: 170, w: 288, h: 56 },
      outcome: { x: 26, y: 252, w: 288, h: 56 },
      next: { x: 26, y: 348, w: 288, h: 56 },
      retry: { x: 26, y: 444, w: 288, h: 56 },
    },
    edges: [null, null, null, null, { fromSide: "r", toSide: "r" }, { fromSide: "l", toSide: "l" }],
  },
  initial: "ok",
  modes: [
    {
      id: "ok",
      group: "Outcome",
      label: "Invalidation succeeds",
      on: ["db", "log", "clear", "outcome", "next"],
      edges: [0, 1, 2, 3],
      caption:
        "CDC lets a consumer observe the committed change and invalidate the cached key; the application only needs to make the database write. The next miss then fetches the price from the source.",
    },
    {
      id: "fail",
      group: "Outcome",
      label: "Invalidation fails",
      on: ["db", "log", "clear", "outcome", "retry"],
      edges: [0, 1, 2, 4, 5],
      caption:
        "A database commit and a separate cache delete can partly succeed, so the consumer still needs retries or replay after failure. A late or missed event can leave a stale copy until a later invalidation or expiry.",
    },
  ],
};

export default spec;
