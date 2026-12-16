/**
 * Replaces the commit-wait chain (concepts.md "TrueTime: reason about clock
 * uncertainty"). One path, so one mode: a static left-to-right figure, stacked
 * on phones. The caption quotes the TrueTime and external-consistency
 * paragraphs above the figure. The 100–110 ms interval is the controller's
 * truetime sim, so it is not repeated here.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/25-commit-wait",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Commit-wait: the timestamp must be in the past before the ack",
  source: { kind: "mermaid", hash: "097c6e23de682ac9", heading: "TrueTime: reason about clock uncertainty" },
  w: 662,
  h: 80,
  nodes: [
    { id: "ts", x: 4, y: 12, w: 130, h: 56, lines: ["Choose a commit", "timestamp"] },
    { id: "rep", x: 166, y: 6, w: 152, h: 68, lines: ["Satisfy replication", "and transaction", "requirements"] },
    { id: "wait", x: 350, y: 6, w: 166, h: 68, lines: ["Ensure the timestamp", "is definitely", "in the past"] },
    { id: "ack", x: 548, y: 12, w: 110, h: 56, lines: ["Acknowledge", "the commit"] },
  ],
  edges: [
    { from: "ts", to: "rep", d: "M134 40 H164" },
    { from: "rep", to: "wait", d: "M318 40 H348" },
    { from: "wait", to: "ack", d: "M516 40 H546" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "wait",
      label: "Commit-wait",
      on: ["ts", "rep", "wait", "ack"],
      caption:
        "Spanner's TrueTime returns a time interval with bounded uncertainty, and Spanner combines timestamp selection, replication, concurrency control, and commit-wait to provide external consistency. If one transaction completes before another begins, their serialization order respects that real-time order.",
    },
  ],
};

export default spec;
