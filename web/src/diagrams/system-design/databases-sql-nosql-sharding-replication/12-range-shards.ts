/**
 * Replaces the range-sharding flowchart (concepts.md "Partitioning and
 * sharding strategies"). Each shard's key range is its eyebrow so three
 * shards fit side by side on a phone. Modes: the split, the copies, and the
 * section's Ana example (user ID 42 falls in keys 0–333, so it routes to A;
 * a replica of A copies her orders without moving A's users). Captions avoid
 * the "independent choices" paragraph right after the figure.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/12-range-shards",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A shard holds part of the keyspace; replication copies it",
  source: { kind: "mermaid", hash: "d056f83a192f55b8", heading: "Partitioning and sharding strategies" },
  w: 458,
  h: 232,
  nodes: [
    { id: "all", x: 99, y: 4, w: 260, h: 44, lines: ["Example range-partitioned dataset"] },
    { id: "a", x: 4, y: 88, w: 110, h: 52, eyebrow: "keys 0–333", lines: ["Shard A"] },
    { id: "b", x: 174, y: 88, w: 110, h: 52, eyebrow: "keys 334–666", lines: ["Shard B"] },
    { id: "c", x: 344, y: 88, w: 110, h: 52, eyebrow: "keys 667–999", lines: ["Shard C"] },
    { id: "a1", x: 4, y: 172, w: 110, h: 56, lines: ["A primary", "+ replicas"] },
    { id: "b1", x: 174, y: 172, w: 110, h: 56, lines: ["B primary", "+ replicas"] },
    { id: "c1", x: 344, y: 172, w: 110, h: 56, lines: ["C primary", "+ replicas"] },
  ],
  edges: [
    { from: "all", to: "a", d: "M99 26 H59 V86" },
    { from: "all", to: "b", d: "M229 48 V86" },
    { from: "all", to: "c", d: "M359 26 H399 V86" },
    { from: "a", to: "a1", d: "M59 140 V170" },
    { from: "b", to: "b1", d: "M229 140 V170" },
    { from: "c", to: "c1", d: "M399 140 V170" },
  ],
  // Phones: the same three columns, tightened; the dataset spans all three so every link drops straight.
  narrow: {
    w: 340,
    h: 224,
    nodes: {
      all: { x: 30, y: 4, w: 280, h: 44 },
      a: { x: 4, y: 80, w: 96, h: 52 },
      b: { x: 122, y: 80, w: 96, h: 52 },
      c: { x: 240, y: 80, w: 96, h: 52 },
      a1: { x: 4, y: 164, w: 96, h: 56 },
      b1: { x: 122, y: 164, w: 96, h: 56 },
      c1: { x: 240, y: 164, w: 96, h: 56 },
    },
    edges: [
      { d: "M52 48 V78" },
      { d: "M170 48 V78" },
      { d: "M288 48 V78" },
      { d: "M52 132 V162" },
      { d: "M170 132 V162" },
      { d: "M288 132 V162" },
    ],
  },
  initial: "shards",
  modes: [
    {
      id: "shards",
      group: "Show",
      label: "Shards",
      on: ["all", "a", "b", "c"],
      caption:
        "If the dataset keeps growing, split it into subsets and place those subsets on different machines. A shard holds part of the keyspace.",
    },
    {
      id: "copies",
      group: "Show",
      label: "Replicas",
      on: ["a", "b", "c", "a1", "b1", "c1"],
      caption: "Replication keeps copies of each shard's part: a primary and its replicas.",
    },
    {
      id: "ana",
      group: "Show",
      label: "User 42",
      on: ["all", "a", "a1"],
      caption:
        "Ana's user ID 42 falls in keys 0–333, so it routes to shard A. Adding a replica of A creates another copy of Ana's orders; it does not move half of A's users to a new write owner.",
    },
  ],
};

export default spec;
