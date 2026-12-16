/**
 * Replaces the LSM-tree write flowchart (concepts.md "LSM-tree: buffer, flush,
 * and merge"). Modes step through the write, the flush and compaction;
 * captions quote the paragraphs before the figure, the compaction paragraph,
 * and the section's order 9001 example (created, then paid). The WAL branches
 * left so the long compaction label has free space beside its link. Phones run
 * the chain down a left rail with WAL beside the write.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/10-lsm-write",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Buffer in memory, flush to SSTables, then merge",
  source: { kind: "mermaid", hash: "f217596aee2dc79e", heading: "LSM-tree: buffer, flush, and merge" },
  w: 414,
  h: 384,
  nodes: [
    { id: "write", x: 238, y: 4, w: 124, h: 44, shape: "pill", lines: ["Incoming write"] },
    { id: "wal", x: 4, y: 80, w: 124, h: 56, lines: ["WAL", "recovery record"] },
    { id: "mem", x: 228, y: 80, w: 144, h: 56, lines: ["Memtable", "sorted data in RAM"] },
    { id: "l0", x: 190, y: 176, w: 220, h: 44, lines: ["New immutable SSTables in L0"] },
    { id: "l1", x: 220, y: 266, w: 160, h: 44, lines: ["L1 and larger levels"] },
    { id: "older", x: 218, y: 336, w: 164, h: 44, lines: ["L2 and deeper levels"] },
  ],
  edges: [
    { from: "write", to: "wal", d: "M238 26 H66 V78" },
    { from: "write", to: "mem", d: "M300 48 V78" },
    { from: "mem", to: "l0", label: "Flush", d: "M300 136 V174", lx: 293, ly: 159, lanchor: "end" },
    { from: "l0", to: "l1", label: "Compaction merges and rewrites", d: "M300 220 V264", lx: 293, ly: 246, lanchor: "end" },
    { from: "l1", to: "older", d: "M300 310 V334" },
  ],
  narrow: {
    w: 340,
    h: 406,
    nodes: {
      write: { x: 26, y: 4, w: 140, h: 56 },
      wal: { x: 190, y: 4, w: 124, h: 56 },
      mem: { x: 26, y: 100, w: 200, h: 56 },
      l0: { x: 26, y: 196, w: 240, h: 44 },
      l1: { x: 26, y: 288, w: 200, h: 44 },
      older: { x: 26, y: 358, w: 200, h: 44 },
    },
    edges: [
      { d: "M166 32 H188" },
      { d: "M60 60 V98" },
      { d: "M60 156 V194", lx: 67, ly: 180, lanchor: "start" },
      { d: "M60 240 V286", lx: 67, ly: 268, lanchor: "start" },
      { d: "M60 332 V356" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Whole path",
      on: ["write", "wal", "mem", "l0", "l1", "older"],
      caption:
        "The main benefit is batching and sequential I/O. The deferred work still has to happen during flushing and compaction.",
    },
    {
      id: "write",
      group: "Follow",
      label: "Write",
      on: ["write", "wal", "mem"],
      caption:
        "An LSM-tree initially records updates in a log and an in-memory sorted buffer called a memtable. The configured WAL policy determines when an acknowledgement becomes durable.",
    },
    {
      id: "flush",
      group: "Follow",
      label: "Flush",
      on: ["mem", "l0"],
      caption:
        "When a memtable fills, the engine flushes sorted data into an immutable SSTable, a sorted string table. An older SSTable is not edited in place for each update.",
    },
    {
      id: "compact",
      group: "Follow",
      label: "Compaction",
      on: ["l0", "l1", "older"],
      caption:
        "Compaction merges files, reconciles versions, and eventually reclaims obsolete data. For order 9001, it keeps the required paid version and removes the older created version when retention and snapshots allow.",
    },
  ],
};

export default spec;
