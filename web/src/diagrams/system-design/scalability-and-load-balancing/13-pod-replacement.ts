/**
 * Replaces the pod-replacement diagram (concepts.md "The 12-factor app
 * principle: Processes should be stateless", "Pod replacement"). Captions
 * come from that section's Kubernetes example and its closing line.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/13-pod-replacement",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Pod D replaces Pod A and reaches the same external state",
  source: { kind: "mermaid", hash: "c4070d97044409af", heading: "The 12-factor app principle: Processes should be stateless" },
  w: 690,
  h: 202,
  groups: [
    { id: "before", label: "Before", x: 4, y: 4, w: 166, h: 86 },
    { id: "after", label: "After", x: 555, y: 4, w: 131, h: 86 },
  ],
  nodes: [
    { id: "a", x: 16, y: 28, w: 142, h: 52, lines: ["Pod A", "serving requests"] },
    { id: "x", x: 200, y: 30, w: 140, h: 48, tone: "warn", lines: ["Pod A terminates"] },
    { id: "d", x: 567, y: 28, w: 107, h: 52, lines: ["Pod D", "replacement"] },
    {
      id: "s",
      x: 225,
      y: 140,
      w: 240,
      h: 56,
      shape: "store",
      lines: ["External state", "Database · Redis · S3 · Queue"],
    },
  ],
  edges: [
    { from: "a", to: "s", dashed: true, d: "M87 80 V168 H223" },
    { from: "d", to: "s", dashed: true, d: "M620 80 V168 H467" },
    { from: "a", to: "x", d: "M158 54 H198" },
    { from: "x", to: "d", label: "Kubernetes starts a replacement", d: "M340 54 H565", lx: 452, ly: 48 },
  ],
  // Phones: before, the termination, after, then the shared state; Pod A's link takes the left gutter.
  narrow: {
    w: 340,
    h: 392,
    nodes: {
      a: { x: 26, y: 28, w: 288, h: 52 },
      x: { x: 26, y: 124, w: 288, h: 48 },
      d: { x: 26, y: 238, w: 288, h: 52 },
      s: { x: 26, y: 330, w: 288, h: 56 },
    },
    groups: [
      { id: "before", label: "Before", x: 14, y: 4, w: 312, h: 82 },
      { id: "after", label: "After", x: 14, y: 214, w: 312, h: 86 },
    ],
    edges: [
      { d: "M26 54 H6 V358 H24" },
      { d: "M170 290 V328" },
      { d: "M170 80 V122" },
      { d: "M80 172 V236", lx: 88, ly: 200, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Replace",
      label: "Whole story",
      on: ["a", "x", "d", "s"],
      caption:
        "Kubernetes may terminate Pod A and start a replacement, Pod D, that reaches the same external state. Replaceable pods let the platform reschedule, scale, and deploy freely.",
    },
    {
      id: "before",
      group: "Replace",
      label: "Before",
      on: ["a", "s"],
      caption: "Pod A serves requests, while the state it relies on lives outside it: a database, Redis, S3, or a queue.",
    },
    {
      id: "term",
      group: "Replace",
      label: "Pod A terminates",
      on: ["a", "x"],
      caption:
        "Kubernetes may terminate Pod A. This should be safe, because Pod A should not contain the only copy of important application state.",
    },
    {
      id: "after",
      group: "Replace",
      label: "After",
      on: ["x", "d", "s"],
      caption:
        "Kubernetes starts a replacement, Pod D, which reaches the same external state. The application is no longer dependent on the lifetime of a specific machine.",
    },
  ],
};

export default spec;
