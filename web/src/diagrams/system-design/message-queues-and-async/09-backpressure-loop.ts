/**
 * Replaces the backpressure flowchart (concepts.md "Consumer groups, offsets,
 * backpressure and consumer lag"). The poll/write spine runs down the left;
 * the slow-database loop comes back into the consumer from the right, and the
 * commit runs up to the group offset. Modes split the steady path from the
 * slow-database loop. Captions use the offset-commit and lag paragraphs before
 * the figure and the max.poll.records paragraph after the rates; the pull /
 * prefetch paragraph right after the figure is left to the page (the
 * controller's `group` sim covers the rates).
 * Phones: one column (offset, then database); the write edge skips the offset
 * on the right, and the loop back to the consumer takes the left gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/09-backpressure-loop",
  topic: "message-queues-and-async",
  family: "flow",
  title: "When the database slows, pause work but keep polling",
  source: { kind: "mermaid", hash: "542bf2b3b2be7432", heading: "Consumer groups, offsets, backpressure and consumer lag" },
  w: 606,
  h: 260,
  nodes: [
    { id: "k", x: 4, y: 6, w: 222, h: 48, shape: "store", lines: ["Kafka partition retains input"] },
    { id: "w", x: 63, y: 100, w: 104, h: 44, lines: ["Consumer"] },
    { id: "d", x: 63, y: 210, w: 104, h: 44, lines: ["Database"] },
    { id: "s", x: 300, y: 210, w: 300, h: 44, lines: ["Pause partitions or reduce in-flight work"] },
    { id: "o", x: 340, y: 8, w: 120, h: 44, lines: ["Group offset"] },
  ],
  edges: [
    { from: "k", to: "w", label: "Poll a bounded batch", d: "M115 54 V98", lx: 122, ly: 81, lanchor: "start" },
    { from: "w", to: "d", label: "Write or batch requests", d: "M115 144 V208", lx: 122, ly: 181, lanchor: "start" },
    { from: "d", to: "s", label: "Slow or saturated", d: "M167 232 H298", lx: 232, ly: 226 },
    { from: "s", to: "w", label: "Continue polling for group membership", d: "M450 210 V133 H169", lx: 309, ly: 150 },
    { from: "w", to: "o", label: "Commit only completed progress", d: "M167 111 H400 V54", lx: 284, ly: 105 },
  ],
  narrow: {
    w: 340,
    h: 420,
    nodes: {
      k: { x: 26, y: 6, w: 222, h: 48 },
      w: { x: 26, y: 100, w: 104, h: 44 },
      o: { x: 26, y: 190, w: 120, h: 44 },
      d: { x: 26, y: 280, w: 104, h: 44 },
      s: { x: 26, y: 370, w: 300, h: 44 },
    },
    edges: [
      { d: "M78 54 V98", lx: 85, ly: 81, lanchor: "start" },
      { d: "M130 122 H300 V302 H132", lx: 293, ly: 262, lanchor: "end" },
      { d: "M78 324 V368", lx: 85, ly: 351, lanchor: "start" },
      { d: "M26 392 H12 V122 H24", lx: 23, ly: 257, lrot: true },
      { d: "M78 144 V188", lx: 85, ly: 171, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Show",
      label: "Whole loop",
      on: ["k", "w", "d", "s", "o"],
      caption:
        "The partition retains input while the consumer polls bounded batches, writes them to the database, and commits its progress. A stable backlog can be healthy within its latency target; a growing backlog calls for diagnosis.",
    },
    {
      id: "steady",
      group: "Show",
      label: "Keeping up",
      on: ["k", "w", "d", "o"],
      edges: [0, 1, 4],
      caption:
        "If a worker has processed offset 40 and commits 41, a replacement starts reading at 41. Committing 41 before applying 40 can skip it, so commit after the contiguous completed range when correctness depends on that boundary.",
    },
    {
      id: "slow",
      group: "Show",
      label: "Database slow",
      on: ["w", "d", "s"],
      edges: [1, 2, 3],
      caption:
        "When the database is slow or saturated, pause partitions or reduce in-flight work, but keep polling. At 700 ms per record, 500 serial records take 350 seconds, which exceeds a five-minute max.poll.interval.ms and can trigger a rebalance.",
    },
  ],
};

export default spec;
