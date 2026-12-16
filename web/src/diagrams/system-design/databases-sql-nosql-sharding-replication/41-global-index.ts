/**
 * Replaces the global-index flowchart (concepts.md "Global: route by the
 * indexed value"). Two real paths meet at the index entry: the order's write
 * keeps the entry current, and the status query reads it. A third mode follows
 * the section's own lag example (9001 and 9002). The cross-partition-write
 * paragraph right after the figure is left to the page. The index is the
 * store the figure is about.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/41-global-index",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A global index: route the query by status",
  source: { kind: "mermaid", hash: "5f0c835a9230d703", heading: "Global: route by the indexed value" },
  w: 446,
  h: 332,
  nodes: [
    { id: "order", x: 4, y: 6, w: 194, h: 56, lines: ["Order", "on a user-owned base shard"] },
    { id: "search", x: 254, y: 12, w: 188, h: 44, shape: "pill", lines: ["Query status = refunded"] },
    { id: "index", x: 149, y: 102, w: 148, h: 60, shape: "store", lines: ["Global index entry", "keyed by status"] },
    { id: "results", x: 142, y: 188, w: 162, h: 56, lines: ["Matching references", "or projected fields"] },
    { id: "base", x: 103, y: 270, w: 240, h: 56, lines: ["Fetch base rows", "if the projection is insufficient"] },
  ],
  edges: [
    { from: "order", to: "index", d: "M100 62 V82 H190 V100" },
    { from: "search", to: "index", d: "M348 56 V82 H256 V100" },
    { from: "index", to: "results" },
    { from: "results", to: "base" },
  ],
  narrow: {
    w: 340,
    h: 398,
    nodes: {
      order: { x: 26, y: 6, w: 194, h: 56 },
      search: { x: 126, y: 84, w: 188, h: 44 },
      index: { x: 96, y: 168, w: 148, h: 60 },
      results: { x: 89, y: 254, w: 162, h: 56 },
      base: { x: 50, y: 336, w: 240, h: 56 },
    },
    edges: [{ d: "M60 62 V198 H94" }, { d: "M184 128 V166" }, null, null],
  },
  initial: "read",
  modes: [
    {
      id: "read",
      group: "Follow",
      label: "Query by status",
      on: ["search", "index", "results", "base"],
      caption:
        "A lookup on status can go to the relevant index keyspace rather than probing every base shard. If the projection is insufficient, fetch the base rows.",
    },
    {
      id: "write",
      group: "Follow",
      label: "Index the order",
      on: ["order", "index"],
      caption:
        "A global secondary index has its own placement based on indexed attributes, independent of the user-owned base shard. DynamoDB GSIs are eventually consistent; some distributed SQL databases maintain global indexes transactionally.",
    },
    {
      id: "lag",
      group: "Follow",
      label: "Index lag",
      on: ["order", "search", "index", "results"],
      caption:
        "A global index could map refunded to references for both 9001 and 9002. After 9001 changes status, an asynchronous index may briefly omit it, so support's list can lag.",
    },
  ],
};

export default spec;
