/**
 * Replaces the shard-key routing flowchart (concepts.md "The shard key decides
 * which queries stay on one shard"). One mode per answer; captions quote the
 * paragraph before the figure and the section's two questions (Ana's "Show
 * my orders" and support's "Show every refunded order"), not the
 * scatter-gather paragraph right after it. Branch labels sit on the inner side
 * of each drop, as in the N+1 figure. Phones: the Yes outcome sits under the
 * question, offset right; the No rail runs down the left to the gather step.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/13-shard-key-query",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A query with the shard key can target one shard",
  source: { kind: "mermaid", hash: "9723ac603378a224", heading: "The shard key decides which queries stay on one shard" },
  w: 486,
  h: 296,
  nodes: [
    { id: "query", x: 138, y: 4, w: 210, h: 44, shape: "pill", lines: ["Find a user's recent orders"] },
    { id: "key", x: 157, y: 78, w: 172, h: 56, shape: "decision", lines: ["Does the query supply", "the shard key?"] },
    { id: "one", x: 4, y: 166, w: 214, h: 44, tone: "ok", lines: ["Route to the relevant shard"] },
    { id: "many", x: 278, y: 166, w: 204, h: 44, tone: "warn", lines: ["Scatter to multiple shards"] },
    { id: "gather", x: 310, y: 236, w: 140, h: 56, lines: ["Gather and merge", "partial results"] },
  ],
  edges: [
    { from: "query", to: "key", d: "M243 48 V76" },
    { from: "key", to: "one", label: "Yes", d: "M157 106 H111 V164", lx: 118, ly: 146, lanchor: "start" },
    { from: "key", to: "many", label: "No", d: "M329 106 H380 V164", lx: 373, ly: 146, lanchor: "end" },
    { from: "many", to: "gather", d: "M380 210 V234" },
  ],
  narrow: {
    w: 340,
    h: 366,
    nodes: {
      query: { x: 26, y: 6, w: 210, h: 44 },
      key: { x: 26, y: 76, w: 180, h: 56 },
      one: { x: 94, y: 158, w: 220, h: 44 },
      many: { x: 26, y: 236, w: 210, h: 44 },
      gather: { x: 26, y: 306, w: 150, h: 56 },
    },
    edges: [
      { d: "M60 50 V74" },
      { d: "M206 104 H262 V156", lx: 234, ly: 98 },
      { d: "M60 132 V234", lx: 67, ly: 150, lanchor: "start" },
      { d: "M60 280 V304" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Shard key?",
      label: "Both answers",
      on: ["query", "key", "one", "many", "gather"],
      caption:
        "For orders commonly read by customer, user_id may keep each customer's orders together. A query including that key can target the relevant shard.",
    },
    {
      id: "yes",
      group: "Shard key?",
      label: "Yes",
      on: ["query", "key", "one"],
      caption: "Ana's question, “Show my orders,” supplies user_id = 42. It can target her shard.",
    },
    {
      id: "no",
      group: "Shard key?",
      label: "No",
      on: ["query", "key", "many", "gather"],
      caption:
        "Support's question, “Show every refunded order,” does not supply a user ID. Without another lookup path, it must ask multiple shards and merge their answers.",
    },
  ],
};

export default spec;
