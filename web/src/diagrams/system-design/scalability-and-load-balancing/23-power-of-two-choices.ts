/**
 * Replaces the power-of-two-choices flowchart (concepts.md "Power of two
 * choices: sample instead of ranking the whole fleet"). Modes follow the
 * section's three numbered steps; the sample A = 12 and D = 5 and the
 * 10,000-backend fleet are the section's own example values.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/23-power-of-two-choices",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Power of two choices compares a random pair",
  source: {
    kind: "mermaid",
    hash: "12713bf626b4479e",
    heading: "Power of two choices: sample instead of ranking the whole fleet",
  },
  w: 690,
  h: 230,
  nodes: [
    { id: "r", x: 4, y: 62, w: 110, h: 48, shape: "pill", lines: ["New request"] },
    { id: "s", x: 138, y: 58, w: 140, h: 56, lines: ["Randomly sample", "two backends"] },
    { id: "a", x: 318, y: 20, w: 120, h: 44, lines: ["A: 12 active"] },
    { id: "d", x: 318, y: 108, w: 120, h: 44, lines: ["D: 5 active"] },
    { id: "p", x: 478, y: 56, w: 160, h: 60, shape: "decision", lines: ["Compare the sample"] },
    { id: "w", x: 503, y: 176, w: 110, h: 48, tone: "ok", lines: ["Send to D"] },
  ],
  edges: [
    { from: "r", to: "s" },
    { from: "s", to: "a" },
    { from: "s", to: "d" },
    { from: "a", to: "p", tf: 0.35 },
    { from: "d", to: "p", tf: 0.65 },
    { from: "p", to: "w", label: "choose lower load" },
  ],
  narrow: {
    w: 340,
    h: 396,
    nodes: {
      r: { x: 95, y: 6, w: 150, h: 40 },
      s: { x: 70, y: 70, w: 200, h: 56 },
      a: { x: 26, y: 160, w: 130, h: 48 },
      d: { x: 184, y: 160, w: 130, h: 48 },
      p: { x: 70, y: 242, w: 200, h: 56 },
      w: { x: 105, y: 342, w: 130, h: 48 },
    },
    edges: [
      null,
      { d: "M170 126 V143 H91 V158" },
      { d: "M170 126 V143 H249 V158" },
      { d: "M91 208 V240" },
      { d: "M249 208 V240" },
      null,
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Step",
      label: "Whole method",
      on: ["r", "s", "a", "d", "p", "w"],
      caption:
        "A fleet with 10,000 backends makes a global “least loaded” ranking expensive and quickly stale. P2C avoids that ranking by comparing a random sample of two.",
    },
    {
      id: "sample",
      group: "Step",
      label: "Sample",
      on: ["r", "s", "a", "d"],
      caption: "Step 1: pick two healthy backends at random. Here the sample is A and D.",
    },
    {
      id: "compare",
      group: "Step",
      label: "Compare",
      on: ["a", "d", "p"],
      caption: "Step 2: read the load signal for those two. A has 12 active requests and D has 5.",
    },
    {
      id: "choose",
      group: "Step",
      label: "Choose",
      on: ["d", "p", "w"],
      edges: [4, 5],
      caption:
        "Step 3: send the request to the less loaded one, D. P2C does not need to prove that D is the least loaded backend in the entire fleet.",
    },
  ],
};

export default spec;
