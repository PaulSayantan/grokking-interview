/**
 * Replaces the WAL/redo-log commit flowchart (concepts.md "Pages and logs
 * explain the storage behavior"). Modes: the commit path, the later page
 * write, and the section's crash example (Ana's ₹70 balance), which lights
 * only what survives the crash: the durable log and the acknowledgement.
 * The chain is centred over the fork; phones stack it (one skip edge).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/02-log-first",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Log first, write pages later",
  source: { kind: "mermaid", hash: "1965a7338fff3486", heading: "Pages and logs explain the storage behavior" },
  w: 458,
  h: 332,
  nodes: [
    { id: "change", x: 129, y: 4, w: 200, h: 56, lines: ["Transaction changes data", "in memory"] },
    { id: "log", x: 121, y: 86, w: 216, h: 56, lines: ["Record recovery information", "in WAL or redo log"] },
    { id: "durable", x: 89, y: 168, w: 280, h: 44, lines: ["Make the required log records durable"] },
    {
      id: "ack",
      x: 4,
      y: 252,
      w: 160,
      h: 76,
      tone: "ok",
      lines: ["Acknowledge commit", "under the configured", "durability policy"],
    },
    { id: "flush", x: 224, y: 262, w: 230, h: 56, lines: ["Write changed data pages", "to their final locations later"] },
  ],
  edges: [
    { from: "change", to: "log", d: "M229 60 V84" },
    { from: "log", to: "durable", d: "M229 142 V166" },
    { from: "durable", to: "ack", d: "M149 212 V232 H84 V250" },
    { from: "durable", to: "flush", d: "M309 212 V232 H339 V260" },
  ],
  // Phones: one column in node order; the durable → flush link takes the right gutter.
  narrow: "stack",
  initial: "commit",
  modes: [
    {
      id: "commit",
      group: "Follow",
      label: "Commit",
      on: ["change", "log", "durable", "ack"],
      caption:
        "Changing an in-memory page is not enough to survive a crash. The engine first records recovery information in a sequential log: PostgreSQL's write-ahead log (WAL) or InnoDB's redo log.",
    },
    {
      id: "pages",
      group: "Follow",
      label: "Pages later",
      on: ["change", "log", "durable", "flush"],
      caption:
        "Databases move data in pages: PostgreSQL commonly uses 8 KB pages, and InnoDB defaults to 16 KB. The changed data pages are written to their final locations later.",
    },
    {
      id: "crash",
      group: "Follow",
      label: "Crash before flush",
      on: ["log", "durable", "ack"],
      caption:
        "Ana's new ₹70 balance is still in a RAM page when the machine crashes, but the commit record has reached durable WAL. Recovery replays the logged change, and the balance returns as ₹70 under that durability policy.",
    },
  ],
};

export default spec;
