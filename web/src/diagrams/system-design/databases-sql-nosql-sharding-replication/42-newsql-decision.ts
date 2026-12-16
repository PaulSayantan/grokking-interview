/**
 * Replaces the "does one primary still fit?" decision (concepts.md "Three
 * ways to improve locality", the closing flowchart of "When NewSQL is the
 * right call, and when it is not"). A decision ladder: No continues down to
 * the evaluation, Yes exits right. Captions quote the section's opening
 * scenarios and its closing warning; the workloads paragraph right after the
 * figure is left to the page.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/42-newsql-decision",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Does one primary deployment still fit?",
  source: { kind: "mermaid", hash: "bf72d7d0905391b9", heading: "Three ways to improve locality" },
  w: 502,
  h: 326,
  nodes: [
    { id: "need", x: 16, y: 6, w: 204, h: 44, shape: "pill", lines: ["Need SQL and transactions"] },
    { id: "fits", x: 26, y: 76, w: 184, h: 56, shape: "decision", lines: ["One primary deployment", "still fits?"] },
    {
      id: "simple",
      x: 284,
      y: 68,
      w: 214,
      h: 72,
      lines: ["Keep the simpler deployment", "unless another requirement", "justifies change"],
    },
    { id: "distributed", x: 21, y: 178, w: 194, h: 44, lines: ["Evaluate distributed SQL"] },
    {
      id: "measure",
      x: 7,
      y: 248,
      w: 222,
      h: 72,
      lines: ["Benchmark", "transaction scope, hot rows,", "quorum geography, and failures"],
    },
  ],
  edges: [
    { from: "need", to: "fits" },
    { from: "fits", to: "simple", label: "Yes" },
    { from: "fits", to: "distributed", label: "No" },
    { from: "distributed", to: "measure" },
  ],
  narrow: {
    w: 340,
    h: 418,
    nodes: {
      need: { x: 26, y: 6, w: 204, h: 44 },
      fits: { x: 26, y: 76, w: 184, h: 56 },
      simple: { x: 100, y: 158, w: 214, h: 72 },
      distributed: { x: 26, y: 270, w: 194, h: 44 },
      measure: { x: 26, y: 340, w: 222, h: 72 },
    },
    edges: [
      { d: "M118 50 V74" },
      { d: "M210 104 H250 V156", lx: 230, ly: 98 },
      { d: "M60 132 V268", lx: 67, ly: 200, lanchor: "start" },
      { d: "M123 314 V338" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Answer",
      label: "Question",
      on: ["need", "fits", "simple", "distributed", "measure"],
      caption: "Choose from the transaction scope, geography, and measured bottleneck.",
    },
    {
      id: "yes",
      group: "Answer",
      label: "Still fits",
      on: ["need", "fits", "simple"],
      caption:
        "A single-region workload fits one PostgreSQL primary. Moving it to a three-region distributed SQL cluster may add coordination latency without removing a current limit.",
    },
    {
      id: "no",
      group: "Answer",
      label: "Does not fit",
      on: ["need", "fits", "distributed", "measure"],
      caption:
        "Another application needs transactions over data that exceeds one machine and must remain available after a region fails; managed distributed coordination may be worth the cost. A heavily contended single row can be slower in a distributed system, so benchmark that contended path.",
    },
  ],
};

export default spec;
