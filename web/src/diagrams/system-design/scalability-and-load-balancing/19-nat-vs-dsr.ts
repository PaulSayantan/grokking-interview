/**
 * Replaces the NAT / DSR subgraph pair (concepts.md "How an L4 balancer
 * forwards traffic"). Each subgraph is a group and a mode; captions come from
 * that section's NAT and DSR bullets.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/19-nat-vs-dsr",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "NAT keeps the balancer on both paths; DSR does not",
  source: { kind: "mermaid", hash: "c4f9f125a86f8c61", heading: "How an L4 balancer forwards traffic" },
  w: 690,
  h: 304,
  groups: [
    { id: "nat", x: 4, y: 4, w: 682, h: 124, label: "NAT: balancer stays on both paths" },
    { id: "dsr", x: 4, y: 144, w: 682, h: 156, label: "DSR: backend returns directly" },
  ],
  nodes: [
    { id: "c1", x: 20, y: 40, w: 110, h: 64, shape: "pill", lines: ["Client"] },
    { id: "lb1", x: 250, y: 40, w: 130, h: 64, lines: ["L4 balancer"] },
    { id: "b1", x: 540, y: 40, w: 130, h: 64, lines: ["Backend B"] },
    { id: "c2", x: 20, y: 180, w: 110, h: 64, shape: "pill", lines: ["Client"] },
    { id: "lb2", x: 250, y: 180, w: 130, h: 64, lines: ["L4 balancer"] },
    { id: "b2", x: 540, y: 180, w: 130, h: 64, lines: ["Backend B"] },
  ],
  edges: [
    { from: "c1", to: "lb1", label: "request", ff: 0.35, tf: 0.35 },
    { from: "lb1", to: "b1", label: "rewritten request", ff: 0.35, tf: 0.35 },
    { from: "b1", to: "lb1", label: "response", ff: 0.65, tf: 0.65, lx: 460, ly: 96 },
    { from: "lb1", to: "c1", label: "reverse rewrite", ff: 0.65, tf: 0.65, lx: 190, ly: 96 },
    { from: "c2", to: "lb2", label: "request" },
    { from: "lb2", to: "b2", label: "forwarded request" },
    { from: "b2", to: "c2", label: "direct response", d: "M605 244 V268 H75 V246", lx: 340, ly: 284 },
  ],
  // Phones: each path runs top to bottom; the direct response returns up the left gutter.
  narrow: {
    w: 340,
    h: 560,
    groups: [
      { id: "nat", x: 6, y: 4, w: 328, h: 268, label: "NAT: balancer stays on both paths" },
      { id: "dsr", x: 6, y: 288, w: 328, h: 268, label: "DSR: backend returns directly" },
    ],
    nodes: {
      c1: { x: 110, y: 30, w: 120, h: 44 },
      lb1: { x: 110, y: 120, w: 120, h: 48 },
      b1: { x: 110, y: 214, w: 120, h: 48 },
      c2: { x: 110, y: 314, w: 120, h: 44 },
      lb2: { x: 110, y: 404, w: 120, h: 48 },
      b2: { x: 110, y: 498, w: 120, h: 48 },
    },
    edges: [
      { ff: 0.3, tf: 0.3, lx: 139, ly: 101, lanchor: "end" },
      { ff: 0.3, tf: 0.3, lx: 139, ly: 195, lanchor: "end" },
      { ff: 0.7, tf: 0.7, lx: 201, ly: 195, lanchor: "start" },
      { ff: 0.7, tf: 0.7, lx: 201, ly: 101, lanchor: "start" },
      null,
      null,
      { d: "M110 522 H60 V336 H108", lx: 71, ly: 429, lrot: true },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Path",
      label: "Both",
      on: ["c1", "lb1", "b1", "c2", "lb2", "b2"],
      caption:
        "Two common forwarding paths. With NAT, requests and responses both cross the balancer; with DSR, the backend sends the response directly to the client.",
    },
    {
      id: "nat",
      group: "Path",
      label: "NAT",
      on: ["c1", "lb1", "b1"],
      caption:
        "With NAT, the balancer rewrites packet addresses on the way in and reverses that rewrite on the way out. This is simpler to reason about, but response traffic also consumes balancer capacity.",
    },
    {
      id: "dsr",
      group: "Path",
      label: "DSR",
      on: ["c2", "lb2", "b2"],
      caption:
        "With DSR, the backend sends the response directly to the client, which helps when responses are much larger than requests. The backend must accept traffic for the virtual service address and reply correctly.",
    },
  ],
};

export default spec;
