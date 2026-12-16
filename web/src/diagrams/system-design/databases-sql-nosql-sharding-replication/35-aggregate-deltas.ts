/**
 * Replaces the delta-aggregation chain (concepts.md "Isolation and aggregation
 * solve different problems"). One path, so one mode: a static, neutral figure.
 * The caption quotes the paragraph before the figure (63 servers, about 63
 * updates per second instead of 24,000); the durability caveat right after it
 * is left to the page. The chain reads left to right; phones stack it.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/35-aggregate-deltas",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Aggregate increments before they reach the counter",
  source: { kind: "mermaid", hash: "8a657565bf8c00b8", heading: "Isolation and aggregation solve different problems" },
  w: 672,
  h: 84,
  nodes: [
    { id: "events", x: 4, y: 20, w: 130, h: 44, shape: "pill", lines: ["Many increments"] },
    { id: "buffers", x: 158, y: 6, w: 140, h: 72, lines: ["63 application", "servers accumulate", "deltas"] },
    { id: "flush", x: 322, y: 6, w: 194, h: 72, lines: ["About 63 delta updates/s", "one flush per server", "per second"] },
    { id: "counter", x: 540, y: 16, w: 128, h: 52, shape: "store", lines: ["Stored counter"] },
  ],
  edges: [
    { from: "events", to: "buffers" },
    { from: "buffers", to: "flush" },
    { from: "flush", to: "counter" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "aggregate",
      label: "Aggregate",
      on: ["events", "buffers", "flush", "counter"],
      caption:
        "If only the accumulated count matters, applications can aggregate increments before sending them downstream. The database then sees about 63 updates per second instead of 24,000.",
    },
  ],
};

export default spec;
