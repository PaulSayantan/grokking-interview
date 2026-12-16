/**
 * Replaces the two-request session problem (concepts.md "Stateless design and
 * scaling the app tier", "Why do we need stateless application nodes?").
 * Captions come from that passage and the diagram's own edge labels.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/04-session-in-memory",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A session in App Node A's memory is not found on Node B",
  source: { kind: "mermaid", hash: "d61b5a0161109a37", heading: "Stateless design and scaling the app tier" },
  w: 690,
  h: 342,
  nodes: [
    { id: "u", x: 285, y: 6, w: 120, h: 40, shape: "pill", lines: ["User"] },
    { id: "a", x: 70, y: 96, w: 204, h: 52, lines: ["App Node A"] },
    { id: "s", x: 70, y: 208, w: 204, h: 56, shape: "store", lines: ["App A's memory"] },
    { id: "b", x: 416, y: 96, w: 204, h: 52, lines: ["App Node B"] },
    { id: "m", x: 416, y: 208, w: 204, h: 52, tone: "warn", lines: ["Session not found"] },
    { id: "e", x: 416, y: 284, w: 204, h: 52, tone: "bad", lines: ["Authentication may fail"] },
  ],
  edges: [
    { from: "u", to: "a", label: "1. Login request", d: "M285 26 H172 V94", lx: 180, ly: 64, lanchor: "start" },
    { from: "a", to: "s", label: "Stores session in local memory", d: "M172 148 V206", lx: 180, ly: 181, lanchor: "start" },
    { from: "u", to: "b", label: "2. Next request", d: "M405 26 H518 V94", lx: 510, ly: 64, lanchor: "end" },
    { from: "b", to: "m", label: "Looks for session", d: "M518 148 V206", lx: 526, ly: 181, lanchor: "start" },
    { from: "m", to: "e", d: "M518 260 V282" },
  ],
  // Phones: one column, request 1 then request 2; the second request takes the right gutter.
  narrow: {
    w: 340,
    h: 500,
    nodes: {
      u: { x: 26, y: 4, w: 274, h: 40 },
      a: { x: 26, y: 88, w: 274, h: 52 },
      s: { x: 26, y: 184, w: 274, h: 56 },
      b: { x: 26, y: 270, w: 274, h: 52 },
      m: { x: 26, y: 366, w: 274, h: 52 },
      e: { x: 26, y: 442, w: 274, h: 52 },
    },
    edges: [
      { d: "M60 44 V86", lx: 68, ly: 69, lanchor: "start" },
      { d: "M60 140 V182", lx: 68, ly: 165, lanchor: "start" },
      { d: "M300 24 H320 V296 H302", lx: 316, ly: 160, lrot: true },
      { d: "M60 322 V364", lx: 68, ly: 347, lanchor: "start" },
      { d: "M60 418 V440" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Request",
      label: "Both requests",
      on: ["u", "a", "s", "b", "m", "e"],
      caption:
        "The user's login reaches App Node A, and their next request reaches App Node B. How does Node B know what happened during the previous request?",
    },
    {
      id: "login",
      group: "Request",
      label: "1 Login",
      on: ["u", "a", "s"],
      caption: "The login request reaches App Node A, which stores the session in its local memory.",
    },
    {
      id: "next",
      group: "Request",
      label: "2 Next request",
      on: ["u", "b", "m", "e"],
      caption:
        "The next request reaches App Node B, which looks for the session and does not find it, so authentication may fail. Forcing the user back to Node A creates a dependency on one particular server.",
    },
  ],
};

export default spec;
