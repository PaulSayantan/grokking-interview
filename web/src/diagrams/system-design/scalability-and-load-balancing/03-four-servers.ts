/**
 * Replaces the "Four servers" card (concepts.md "First, understand linear vs.
 * sublinear scaling"). "Ideal" is the card itself; "Shared counter" is the
 * paragraph right after it, where all four servers update one database counter.
 * The prose gives no reduced QPS figure, so that mode says only "less than 4×".
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/03-four-servers",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Four servers: linear capacity, until they share a counter",
  source: { kind: "mermaid", hash: "517f6520736febf2", heading: "First, understand linear vs. sublinear scaling" },
  w: 690,
  h: 208,
  groups: [{ id: "four", label: "Four servers", x: 4, y: 4, w: 682, h: 94 }],
  nodes: [
    { id: "s1", x: 16, y: 30, w: 96, h: 56, lines: ["Server 1", "2,000 QPS"] },
    { id: "s2", x: 134, y: 30, w: 96, h: 56, lines: ["Server 2", "2,000 QPS"] },
    { id: "s3", x: 252, y: 30, w: 96, h: 56, lines: ["Server 3", "2,000 QPS"] },
    { id: "s4", x: 370, y: 30, w: 96, h: 56, lines: ["Server 4", "2,000 QPS"] },
    { id: "ideal", x: 500, y: 30, w: 174, h: 56, tone: "ok", lines: ["8,000 QPS", "ideal linear capacity"] },
    {
      id: "counter",
      x: 16,
      y: 146,
      w: 450,
      h: 56,
      shape: "store",
      lines: ["Shared database counter", "servers wait for one another"],
    },
    { id: "sub", x: 500, y: 146, w: 174, h: 56, tone: "warn", lines: ["Less than 4× capacity", "sublinear scaling"] },
  ],
  edges: [
    { from: "s1", to: "counter", d: "M64 86 V144" },
    { from: "s2", to: "counter", d: "M182 86 V144" },
    { from: "s3", to: "counter", d: "M300 86 V144" },
    { from: "s4", to: "counter", d: "M418 86 V144" },
    { from: "counter", to: "sub", d: "M466 174 H498" },
  ],
  // Phones: a 2 × 2 grid with the total inside the card. The top row reaches the
  // counter by the side gutters; the bottom row drops past the total's edges.
  narrow: {
    w: 340,
    h: 430,
    nodes: {
      s1: { x: 26, y: 30, w: 130, h: 52 },
      s2: { x: 184, y: 30, w: 130, h: 52 },
      s3: { x: 26, y: 104, w: 130, h: 52 },
      s4: { x: 184, y: 104, w: 130, h: 52 },
      ideal: { x: 62, y: 182, w: 216, h: 52 },
      counter: { x: 26, y: 280, w: 288, h: 60 },
      sub: { x: 26, y: 372, w: 288, h: 52 },
    },
    groups: [{ id: "four", label: "Four servers", x: 14, y: 4, w: 312, h: 242 }],
    edges: [
      { d: "M26 56 H8 V310 H24" },
      { d: "M314 56 H332 V310 H316" },
      { d: "M46 156 V278" },
      { d: "M294 156 V278" },
      { d: "M170 340 V370" },
    ],
  },
  initial: "ideal",
  modes: [
    {
      id: "ideal",
      group: "Scaling",
      label: "Ideal",
      on: ["s1", "s2", "s3", "s4", "ideal"],
      caption:
        "If requests are independent and there are no shared bottlenecks, four servers at 2,000 QPS each give 8,000 QPS. That is linear scaling: 4 servers give you 4× capacity.",
    },
    {
      id: "shared",
      group: "Scaling",
      label: "Shared counter",
      on: ["s1", "s2", "s3", "s4", "counter", "sub"],
      caption:
        "Now all four servers must update the same shared database counter, so they wait for one another at that resource. Scaling becomes sublinear: 4 servers give you less than 4× capacity.",
    },
  ],
};

export default spec;
