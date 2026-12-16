/**
 * Replaces the "before stateless design" flowchart (concepts.md "How all of
 * this connects with load balancing ?"). Captions follow that section's
 * "Previously, we had a problem" list.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/16-session-on-one-node",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Before stateless design, the user depends on one node",
  source: { kind: "mermaid", hash: "79e94e2b7237500f", heading: "How all of this connects with load balancing ?" },
  w: 690,
  h: 200,
  nodes: [
    { id: "user", x: 4, y: 18, w: 120, h: 48, shape: "pill", lines: ["User"] },
    { id: "a", x: 290, y: 16, w: 180, h: 52, lines: ["App Node A"] },
    { id: "s", x: 506, y: 16, w: 180, h: 52, lines: ["Session stored locally"] },
    { id: "b", x: 290, y: 140, w: 180, h: 52, lines: ["App Node B"] },
    { id: "f", x: 506, y: 140, w: 180, h: 52, tone: "bad", lines: ["Session unavailable"] },
  ],
  edges: [
    { from: "user", to: "a" },
    { from: "a", to: "s" },
    {
      from: "user",
      to: "b",
      label: "Next request routed elsewhere",
      dashed: true,
      d: "M64 66 V166 H288",
      lx: 176,
      ly: 160,
    },
    { from: "b", to: "f" },
  ],
  // Phones: one column; the next request skips down the right gutter to App Node B.
  narrow: "stack",
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Request",
      label: "Both requests",
      on: ["user", "a", "s", "b", "f"],
      caption:
        "Before stateless design, the user depends on a particular application node. App A stores the session locally, so App B cannot see it.",
    },
    {
      id: "first",
      group: "Request",
      label: "Login on A",
      on: ["user", "a", "s"],
      caption: "The user logs in through App A, which stores the session locally, in its own memory.",
    },
    {
      id: "next",
      group: "Request",
      label: "Next request",
      on: ["user", "b", "f"],
      caption: "The next request is routed elsewhere and reaches App B. App B doesn't know the user's session.",
    },
  ],
};

export default spec;
