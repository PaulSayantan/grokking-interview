/**
 * Replaces the shared-database cascade (concepts.md "Keep the membership check
 * local"). The "Shallow local check" mode and its three nodes come from the
 * same section's remedy paragraphs: a shallow, local membership check, deep
 * dependencies monitored separately, and degraded responses from cached data.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/28-deep-check-outage",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A deep check turns one database failure into a total outage",
  source: { kind: "mermaid", hash: "c324cdd47f95da11", heading: "Keep the membership check local" },
  w: 690,
  h: 374,
  groups: [{ id: "local", label: "Keep the check local", x: 456, y: 84, w: 232, h: 284 }],
  nodes: [
    { id: "db", x: 4, y: 8, w: 434, h: 52, shape: "store", tone: "bad", lines: ["Shared database fails"] },
    { id: "m", x: 466, y: 8, w: 212, h: 52, lines: ["Monitor the database", "separately, for alerts"] },
    { id: "h1", x: 4, y: 100, w: 130, h: 68, tone: "warn", lines: ["App A", "deep check", "fails"] },
    { id: "h2", x: 156, y: 100, w: 130, h: 68, tone: "warn", lines: ["App B", "deep check", "fails"] },
    { id: "h3", x: 308, y: 100, w: 130, h: 68, tone: "warn", lines: ["App C", "deep check", "fails"] },
    { id: "lb", x: 116, y: 208, w: 210, h: 56, lines: ["Load balancer removes", "A, B, and C"] },
    { id: "out", x: 116, y: 296, w: 210, h: 48, tone: "bad", lines: ["Self-inflicted total outage"] },
    { id: "l1", x: 466, y: 110, w: 212, h: 68, lines: ["Shallow local check", "can this process serve", "a minimal request?"] },
    { id: "l2", x: 466, y: 218, w: 212, h: 44, lines: ["A, B, and C stay in the pool"] },
    {
      id: "l3",
      x: 466,
      y: 288,
      w: 212,
      h: 68,
      tone: "ok",
      lines: ["Degraded response", "cached data, or reject only", "ops that need the database"],
    },
  ],
  edges: [
    { from: "db", to: "h1", fromSide: "b", toSide: "t", ff: 0.1498 },
    { from: "db", to: "h2", fromSide: "b", toSide: "t" },
    { from: "db", to: "h3", fromSide: "b", toSide: "t", ff: 0.8502 },
    { from: "h1", to: "lb", fromSide: "b", toSide: "t", tf: 0.2 },
    { from: "h2", to: "lb", fromSide: "b", toSide: "t" },
    { from: "h3", to: "lb", fromSide: "b", toSide: "t", tf: 0.8 },
    { from: "lb", to: "out" },
    { from: "db", to: "m", dashed: true, fromSide: "r", toSide: "l" },
    { from: "l1", to: "l2", label: "passes" },
    { from: "l2", to: "l3" },
  ],
  // Phones: the cascade first, then the monitor and the local-check group;
  // the database's link to the monitor runs down the left gutter.
  narrow: {
    w: 340,
    h: 704,
    groups: [{ id: "local", label: "Keep the check local", x: 16, y: 422, w: 320, h: 276 }],
    nodes: {
      db: { x: 26, y: 6, w: 308, h: 48 },
      h1: { x: 26, y: 84, w: 88, h: 68 },
      h2: { x: 136, y: 84, w: 88, h: 68 },
      h3: { x: 246, y: 84, w: 88, h: 68 },
      lb: { x: 80, y: 184, w: 200, h: 56 },
      out: { x: 70, y: 266, w: 220, h: 48 },
      m: { x: 26, y: 346, w: 308, h: 52 },
      l1: { x: 26, y: 448, w: 300, h: 68 },
      l2: { x: 26, y: 556, w: 300, h: 44 },
      l3: { x: 26, y: 622, w: 300, h: 68 },
    },
    edges: [
      { fromSide: "b", toSide: "t", ff: 0.1429 },
      { fromSide: "b", toSide: "t" },
      { fromSide: "b", toSide: "t", ff: 0.8571 },
      { fromSide: "b", toSide: "t", tf: 0.2 },
      { fromSide: "b", toSide: "t" },
      { fromSide: "b", toSide: "t", tf: 0.8 },
      null,
      { d: "M26 30 H8 V372 H24" },
      null,
      null,
    ],
  },
  initial: "deep",
  modes: [
    {
      id: "deep",
      group: "Check",
      label: "Deep check",
      on: ["db", "h1", "h2", "h3", "lb", "out"],
      caption:
        "Each app node's membership check calls the shared database, so all three fail it together and the balancer removes the entire fleet. Nodes that could still serve cached pages are removed too: the probe increases the blast radius.",
    },
    {
      id: "local",
      group: "Check",
      label: "Shallow local check",
      on: ["db", "m", "l1", "l2", "l3"],
      caption:
        "Keep the membership check shallow and local, and monitor deep dependencies separately. The nodes stay in the pool and can return cached data or a degraded response.",
    },
  ],
};

export default spec;
