/**
 * Replaces the passive-check flowchart (concepts.md "Passive checks: learn
 * from real requests"). Captions come from that section's prose, its
 * active-versus-passive table, and the diagram's own labels.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/27-passive-checks",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Real requests reveal an outlier backend",
  source: { kind: "mermaid", hash: "c04e7b7e4d3ece2d", heading: "Passive checks: learn from real requests" },
  w: 690,
  h: 268,
  nodes: [
    { id: "r", x: 4, y: 66, w: 116, h: 48, shape: "pill", lines: ["Real requests"] },
    { id: "a", x: 148, y: 14, w: 166, h: 56, lines: ["Backend A", "200, 200, 200"] },
    { id: "b", x: 148, y: 110, w: 166, h: 56, tone: "warn", lines: ["Backend B", "timeout, 500, timeout"] },
    { id: "k", x: 342, y: 20, w: 146, h: 44, tone: "ok", lines: ["Keep in pool"] },
    { id: "o", x: 342, y: 110, w: 146, h: 56, shape: "decision", lines: ["Failure threshold", "reached?"] },
    { id: "w", x: 342, y: 206, w: 146, h: 48, lines: ["Keep observing"] },
    { id: "e", x: 528, y: 114, w: 158, h: 48, tone: "bad", lines: ["Temporarily eject B"] },
    { id: "p", x: 528, y: 200, w: 158, h: 60, lines: ["Probe or wait", "before retrying B"] },
  ],
  edges: [
    { from: "r", to: "a" },
    { from: "r", to: "b" },
    { from: "a", to: "k" },
    { from: "b", to: "o" },
    { from: "o", to: "w", label: "No" },
    { from: "o", to: "e", label: "Yes" },
    { from: "e", to: "p" },
  ],
  // Phones: one column with Keep in pool beside Backend A; R→B takes the left
  // gutter and the Yes branch the right gutter.
  narrow: {
    w: 340,
    h: 544,
    nodes: {
      r: { x: 26, y: 6, w: 288, h: 44 },
      a: { x: 26, y: 76, w: 150, h: 56 },
      k: { x: 200, y: 82, w: 114, h: 44 },
      b: { x: 26, y: 158, w: 288, h: 56 },
      o: { x: 26, y: 240, w: 288, h: 56 },
      w: { x: 26, y: 336, w: 288, h: 44 },
      e: { x: 26, y: 406, w: 288, h: 44 },
      p: { x: 26, y: 476, w: 288, h: 60 },
    },
    edges: [
      { fromSide: "b", toSide: "t", ff: 0.26 },
      { fromSide: "l", toSide: "l" },
      null,
      null,
      null,
      { fromSide: "r", toSide: "r" },
      null,
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "All requests",
      on: ["r", "a", "b", "k", "o", "w", "e", "p"],
      caption:
        "Backend B can return 200 from /healthz while real checkout requests time out. A proxy can observe the requests it already forwards: this is passive health checking, also called outlier detection.",
    },
    {
      id: "a",
      group: "Follow",
      label: "Backend A",
      on: ["r", "a", "k"],
      caption: "Backend A answers its real requests with 200, 200, 200, so the proxy keeps it in the pool.",
    },
    {
      id: "below",
      group: "Follow",
      label: "B below threshold",
      on: ["r", "b", "o", "w"],
      caption:
        "Repeated timeouts, connection failures, or 5xx responses are evidence that B is an outlier. Until they reach the failure threshold, the proxy keeps observing.",
    },
    {
      id: "eject",
      group: "Follow",
      label: "B at threshold",
      on: ["r", "b", "o", "e", "p"],
      caption:
        "At the threshold the proxy temporarily ejects B, then probes or waits before retrying it. Passive observation needs enough real traffic and reacts only after some requests fail.",
    },
  ],
};

export default spec;
