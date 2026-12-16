/**
 * Replaces the least-connections flowchart (concepts.md "Least connections:
 * look at unfinished work"). The counts A=12, B=3, C=8, D=5 are the section's
 * own example. The edge to B is listed last so its lit line draws over the
 * shared fork in the "Choose B" mode.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/22-least-connections",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Least connections picks the backend with the fewest",
  source: { kind: "mermaid", hash: "486beb02de9b9375", heading: "Least connections: look at unfinished work" },
  w: 690,
  h: 260,
  nodes: [
    { id: "n", x: 4, y: 107, w: 140, h: 48, shape: "pill", lines: ["New connection"] },
    { id: "cnt", x: 184, y: 101, w: 170, h: 60, shape: "decision", lines: ["Active connections"] },
    { id: "a", x: 546, y: 10, w: 140, h: 44, lines: ["Backend A"] },
    { id: "b", x: 546, y: 76, w: 140, h: 44, tone: "ok", lines: ["Backend B"] },
    { id: "c", x: 546, y: 142, w: 140, h: 44, lines: ["Backend C"] },
    { id: "d", x: 546, y: 208, w: 140, h: 44, lines: ["Backend D"] },
  ],
  edges: [
    { from: "n", to: "cnt" },
    { from: "cnt", to: "a", label: "A = 12", d: "M354 131 H400 V32 H544", lx: 472, ly: 26 },
    { from: "cnt", to: "c", label: "C = 8", d: "M354 131 H400 V164 H544", lx: 472, ly: 158 },
    { from: "cnt", to: "d", label: "D = 5", d: "M354 131 H400 V230 H544", lx: 472, ly: 224 },
    { from: "cnt", to: "b", label: "B = 3: choose", d: "M354 131 H400 V98 H544", lx: 472, ly: 92 },
  ],
  // Phones: the backends hang off a left rail below the decision.
  narrow: {
    w: 340,
    h: 402,
    nodes: {
      n: { x: 51, y: 6, w: 150, h: 40 },
      cnt: { x: 26, y: 70, w: 200, h: 52 },
      a: { x: 196, y: 154, w: 118, h: 44 },
      b: { x: 196, y: 220, w: 118, h: 44 },
      c: { x: 196, y: 286, w: 118, h: 44 },
      d: { x: 196, y: 352, w: 118, h: 44 },
    },
    edges: [
      null,
      { d: "M60 122 V176 H194", lx: 127, ly: 170 },
      { d: "M60 122 V308 H194", lx: 127, ly: 302 },
      { d: "M60 122 V374 H194", lx: 127, ly: 368 },
      { d: "M60 122 V242 H194", lx: 127, ly: 236 },
    ],
  },
  initial: "counts",
  modes: [
    {
      id: "counts",
      group: "Step",
      label: "Read counts",
      on: ["n", "cnt", "a", "b", "c", "d"],
      caption:
        "Suppose active connection counts are A=12, B=3, C=8, D=5. Least connections looks at this unfinished work before it places a new connection.",
    },
    {
      id: "choose",
      group: "Step",
      label: "Choose B",
      on: ["n", "cnt", "b"],
      caption:
        "B has the fewest active connections, so least connections sends the next connection to B. A backend holding several long-lived connections receives less new work while the others catch up.",
    },
  ],
};

export default spec;
