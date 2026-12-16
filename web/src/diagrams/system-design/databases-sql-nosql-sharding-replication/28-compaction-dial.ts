/**
 * Replaces the compaction-policy fan-out (concepts.md "Compaction strategy is
 * a RUM dial"). One mode per policy, as a dial. Node titles add each policy's
 * full name from the section's own definitions ("Size-tiered compaction,
 * STCS"); captions come from those definitions and the shop's product-view
 * example, not from the table under the figure. Phones: one column; LCS and
 * TWCS take the left and right gutters.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/28-compaction-dial",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "One LSM engine, three compaction policies",
  source: { kind: "mermaid", hash: "6e028860141f6d7e", heading: "Compaction strategy is a RUM dial" },
  w: 636,
  h: 180,
  nodes: [
    { id: "lsm", x: 210, y: 6, w: 204, h: 56, shape: "store", lines: ["Same LSM engine,", "different compaction policy"] },
    { id: "stcs", x: 4, y: 108, w: 172, h: 68, lines: ["STCS, size-tiered", "fewer rewrites,", "more overlapping files"] },
    { id: "lcs", x: 214, y: 108, w: 196, h: 68, lines: ["LCS, leveled", "more rewriting,", "fewer candidates per level"] },
    { id: "twcs", x: 448, y: 108, w: 184, h: 68, lines: ["TWCS, time-window", "exploit time windows and", "whole-file expiry"] },
  ],
  edges: [
    { from: "lsm", to: "stcs", d: "M210 34 H90 V106" },
    { from: "lsm", to: "lcs", d: "M312 62 V106" },
    { from: "lsm", to: "twcs", d: "M414 34 H540 V106" },
  ],
  narrow: {
    w: 340,
    h: 350,
    nodes: {
      lsm: { x: 26, y: 6, w: 288, h: 56 },
      stcs: { x: 26, y: 88, w: 288, h: 68 },
      lcs: { x: 26, y: 182, w: 288, h: 68 },
      twcs: { x: 26, y: 276, w: 288, h: 68 },
    },
    edges: [null, { fromSide: "l", toSide: "l" }, { fromSide: "r", toSide: "r" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Policy",
      label: "All three",
      on: ["lsm", "stcs", "lcs", "twcs"],
      caption:
        "Compaction determines which files merge, how often data is rewritten, and how much extra space is temporarily required. The engine is the same; the policy changes where the work lands.",
    },
    {
      id: "stcs",
      group: "Policy",
      label: "STCS",
      on: ["lsm", "stcs"],
      caption:
        "Size-tiered compaction merges similarly sized SSTables, generally reducing repeated rewriting compared with aggressive leveling. More overlapping files can remain, increasing read work and retained space.",
    },
    {
      id: "lcs",
      group: "Policy",
      label: "LCS",
      on: ["lsm", "lcs"],
      caption:
        "Leveled compaction keeps files in L1 and deeper from overlapping in key range within a level, so a point lookup has at most one candidate SSTable per such level. L0 can still have overlapping files.",
    },
    {
      id: "twcs",
      group: "Policy",
      label: "TWCS",
      on: ["lsm", "twcs"],
      caption:
        "Time-window compaction groups files by time windows, such as Monday's product-view events. When an entire file has expired and safety conditions allow, the engine can drop that file together.",
    },
  ],
};

export default spec;
