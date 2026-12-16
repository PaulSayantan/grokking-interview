/**
 * Replaces the local-index scatter-gather flowchart (concepts.md "Local:
 * update beside the base record"). The shards are stores: each holds its own
 * base records and their local status index. Modes split the query into its
 * scatter and gather halves; captions quote the section's opening and its
 * order 9001 / 9002 example. The routing paragraph right after the figure is
 * left to the page. Phones stack the shards: the scatter takes the left rail,
 * the gather the right one.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/40-local-index-scatter",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A local index: ask every shard, then merge",
  source: { kind: "mermaid", hash: "e8e84a83e14074f6", heading: "Local: update beside the base record" },
  w: 508,
  h: 240,
  nodes: [
    { id: "query", x: 118, y: 6, w: 272, h: 44, shape: "pill", lines: ["Find refunded orders without user_id"] },
    { id: "a", x: 4, y: 90, w: 144, h: 60, shape: "store", lines: ["Shard A", "local status index"] },
    { id: "b", x: 182, y: 90, w: 144, h: 60, shape: "store", lines: ["Shard B", "local status index"] },
    { id: "c", x: 360, y: 90, w: 144, h: 60, shape: "store", lines: ["Shard C", "local status index"] },
    { id: "merge", x: 167, y: 190, w: 174, h: 44, lines: ["Merge matching orders"] },
  ],
  edges: [
    { from: "query", to: "a", d: "M180 50 V70 H76 V88" },
    { from: "query", to: "b", d: "M254 50 V88" },
    { from: "query", to: "c", d: "M328 50 V70 H432 V88" },
    { from: "a", to: "merge", d: "M76 150 V170 H200 V188" },
    { from: "b", to: "merge", d: "M254 150 V188" },
    { from: "c", to: "merge", d: "M432 150 V170 H308 V188" },
  ],
  narrow: {
    w: 340,
    h: 390,
    nodes: {
      query: { x: 34, y: 6, w: 272, h: 44 },
      a: { x: 98, y: 90, w: 144, h: 60 },
      b: { x: 98, y: 172, w: 144, h: 60 },
      c: { x: 98, y: 254, w: 144, h: 60 },
      merge: { x: 83, y: 340, w: 174, h: 44 },
    },
    edges: [
      { d: "M68 50 V120 H96" },
      { d: "M68 50 V202 H96" },
      { d: "M68 50 V284 H96" },
      { d: "M242 120 H272 V362 H259" },
      { d: "M242 202 H272 V362 H259" },
      { d: "M242 284 H272 V362 H259" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Scatter-gather",
      on: ["query", "a", "b", "c", "merge"],
      caption:
        "Orders are sharded by user_id, and support asks for all refunded orders, regardless of user. No one base-table shard necessarily contains the answer.",
    },
    {
      id: "scatter",
      group: "Follow",
      label: "Scatter",
      on: ["query", "a", "b", "c"],
      caption:
        "A local secondary index indexes only the base records owned by its shard, so the question goes to every shard's status index.",
    },
    {
      id: "gather",
      group: "Follow",
      label: "Gather",
      on: ["a", "b", "c", "merge"],
      caption:
        "Order 9001 for Ana and order 9002 for Bob are refunded, and their users live on different shards. Support must combine both results for the all-users question.",
    },
  ],
};

export default spec;
