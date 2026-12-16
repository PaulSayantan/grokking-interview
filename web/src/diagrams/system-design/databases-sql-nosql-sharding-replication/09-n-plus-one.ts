/**
 * Replaces the N+1 query flowchart (concepts.md "Fix application query shape
 * too"). One mode per branch; the mode labels are the source's edge labels.
 * Numbers (101 queries, 2 ms per round trip, about 202 ms vs about 4 ms) are
 * the section's own example. Branch labels sit on the inner side of each drop.
 * Phones: the batch outcome sits under the question, offset right, while the
 * one-call-per-order rail runs down the left.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/09-n-plus-one",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "The N+1 query problem",
  source: { kind: "mermaid", hash: "79fc48fc11ad7086", heading: "Fix application query shape too" },
  w: 488,
  h: 226,
  nodes: [
    { id: "orders", x: 174, y: 4, w: 140, h: 44, shape: "pill", lines: ["Load 100 orders"] },
    { id: "choice", x: 149, y: 78, w: 190, h: 48, shape: "decision", lines: ["How are items fetched?"] },
    { id: "many", x: 4, y: 166, w: 180, h: 56, tone: "bad", lines: ["100 additional queries", "101 queries in total"] },
    { id: "batch", x: 244, y: 172, w: 240, h: 44, tone: "ok", lines: ["Retrieve related items together"] },
  ],
  edges: [
    { from: "orders", to: "choice", d: "M244 48 V76" },
    { from: "choice", to: "many", label: "One call per order", d: "M149 102 H94 V164", lx: 101, ly: 146, lanchor: "start" },
    { from: "choice", to: "batch", label: "Batch or join", d: "M339 102 H364 V170", lx: 357, ly: 146, lanchor: "end" },
  ],
  narrow: {
    w: 340,
    h: 296,
    nodes: {
      orders: { x: 26, y: 6, w: 140, h: 44 },
      choice: { x: 26, y: 76, w: 190, h: 48 },
      batch: { x: 74, y: 150, w: 240, h: 44 },
      many: { x: 26, y: 236, w: 180, h: 56 },
    },
    edges: [
      { d: "M60 50 V74" },
      { d: "M60 124 V234", lx: 67, ly: 220, lanchor: "start" },
      { d: "M216 100 H270 V148", lx: 263, ly: 140, lanchor: "end" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Fetch items",
      label: "Both ways",
      on: ["orders", "choice", "many", "batch"],
      caption:
        "An application loads 100 orders with one query, then queries items once for each order. That is 101 queries: the N+1 query problem.",
    },
    {
      id: "many",
      group: "Fetch items",
      label: "One call per order",
      on: ["orders", "choice", "many"],
      caption:
        "Suppose each sequential database round trip takes 2 ms before useful query work. The 101 calls spend about 202 ms on those round trips.",
    },
    {
      id: "batch",
      group: "Fetch items",
      label: "Batch or join",
      on: ["orders", "choice", "batch"],
      caption:
        "One orders query plus one batched items query spends about 4 ms on that part. Returned rows, transfer size, and execution time still matter.",
    },
  ],
};

export default spec;
