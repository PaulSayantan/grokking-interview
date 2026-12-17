/**
 * Replaces the causal-visibility flowchart (concepts.md "Causal
 * consistency"). The dependency chain runs along the top; the replica's
 * question has a Yes path straight to "visible" and a No path through
 * "pending". The quoted question and answer are the section's own example.
 * Modes take each answer to the question; the dependency-metadata paragraph
 * right after the figure is left to the page. Phones: the chain and the Yes
 * rail run down the left; the No branch steps right, then back.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/05-causal-pending",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "A replica holds the answer until it has the question",
  source: { kind: "mermaid", hash: "ade656aef84d1064", heading: "Causal consistency" },
  w: 636,
  h: 238,
  nodes: [
    { id: "a", x: 4, y: 6, w: 208, h: 56, lines: ["Ana writes the question", "“When does the class start?”"] },
    { id: "b", x: 246, y: 12, w: 178, h: 44, lines: ["Ben reads the question"] },
    { id: "c", x: 458, y: 6, w: 166, h: 56, lines: ["Ben posts the answer", "“At 10.”"] },
    { id: "r", x: 451, y: 92, w: 180, h: 56, shape: "decision", lines: ["Has this replica applied", "the question?"] },
    { id: "h", x: 221, y: 98, w: 184, h: 44, lines: ["Keep the answer pending"] },
    { id: "v", x: 224, y: 188, w: 178, h: 44, tone: "ok", lines: ["Make the answer visible"] },
  ],
  edges: [
    { from: "a", to: "b", d: "M212 34 H244" },
    { from: "b", to: "c", d: "M424 34 H456" },
    { from: "c", to: "r", d: "M541 62 V90" },
    { from: "r", to: "h", label: "No", d: "M451 120 H407", lx: 429, ly: 114 },
    { from: "h", to: "v", label: "Question arrives", d: "M313 142 V186", lx: 320, ly: 168, lanchor: "start" },
    { from: "r", to: "v", label: "Yes", d: "M541 148 V210 H404", lx: 472, ly: 204 },
  ],
  narrow: {
    w: 340,
    h: 470,
    nodes: {
      a: { x: 26, y: 6, w: 208, h: 56 },
      b: { x: 26, y: 88, w: 178, h: 44 },
      c: { x: 26, y: 158, w: 166, h: 56 },
      r: { x: 26, y: 240, w: 180, h: 56 },
      h: { x: 130, y: 336, w: 184, h: 44 },
      v: { x: 26, y: 420, w: 178, h: 44 },
    },
    edges: [
      { d: "M100 62 V86" },
      { d: "M100 132 V156" },
      { d: "M100 214 V238" },
      { d: "M206 268 H262 V334", lx: 234, ly: 262 },
      { d: "M167 380 V418", lx: 174, ly: 403, lanchor: "start" },
      { d: "M50 296 V418", lx: 57, ly: 360, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Replica",
      label: "Both cases",
      on: ["a", "b", "c", "r", "h", "v"],
      caption:
        "Ben sees Ana's question and replies, so his answer depends on it. A replica can receive the reply before the original post, and it should hold the reply until it can show the question.",
    },
    {
      id: "yes",
      group: "Replica",
      label: "Has the question",
      on: ["a", "b", "c", "r", "v"],
      caption:
        "This replica has already applied the question, so it can show the answer at once. The dependency comes from Ben's read: a read that observes a write can carry a dependency.",
    },
    {
      id: "no",
      group: "Replica",
      label: "Answer first",
      on: ["a", "b", "c", "r", "h", "v"],
      edges: [0, 1, 2, 3, 4],
      caption:
        "The answer reached this replica before the question, so the replica keeps it pending. When the question arrives, the answer becomes visible, and cause still comes before effect.",
    },
  ],
  text: [
    "Ana writes the question (“When does the class start?”) → Ben reads the question",
    "Ben reads the question → Ben posts the answer (“At 10.”)",
    "Ben posts the answer → Has this replica applied the question?",
    "Has this replica applied the question? → Keep the answer pending (No)",
    "Keep the answer pending → Make the answer visible (Question arrives)",
    "Has this replica applied the question? → Make the answer visible (Yes)",
  ],
};

export default spec;
