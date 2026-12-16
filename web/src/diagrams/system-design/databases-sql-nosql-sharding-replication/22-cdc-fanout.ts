/**
 * Replaces the CDC pipeline flowchart (concepts.md "Follow the committed
 * database log"). Three rows: the commit, the connector and stream (the log
 * drops through the channel), then the three consumers fanning out of the
 * stream. One mode per consumer; captions come from "Treat derived views as
 * eventually updated" (lag, duplicates, ordering scope, the order 9001
 * versions), not from the paragraph under the figure. Phones: one column; the
 * cache and warehouse consumers take the left and right gutters.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/22-cdc-fanout",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "CDC: one committed change log feeds each consumer",
  source: { kind: "mermaid", hash: "409750c8554dfece", heading: "Follow the committed database log" },
  w: 610,
  h: 262,
  nodes: [
    { id: "app", x: 4, y: 8, w: 176, h: 56, shape: "pill", lines: ["Application", "commits the order once"] },
    { id: "db", x: 216, y: 10, w: 184, h: 52, shape: "store", lines: ["Authoritative database"] },
    { id: "log", x: 436, y: 10, w: 170, h: 52, shape: "store", lines: ["Committed change log"] },
    { id: "cdc", x: 4, y: 108, w: 130, h: 48, lines: ["CDC connector"] },
    { id: "stream", x: 170, y: 104, w: 150, h: 56, lines: ["Durable stream", "for example Kafka"] },
    { id: "search", x: 10, y: 206, w: 130, h: 48, lines: ["Search indexer"] },
    { id: "cache", x: 170, y: 202, w: 150, h: 56, lines: ["Cache invalidation", "consumer"] },
    { id: "wh", x: 350, y: 202, w: 166, h: 56, lines: ["Warehouse", "or analytics consumer"] },
  ],
  edges: [
    { from: "app", to: "db", d: "M180 36 H214" },
    { from: "db", to: "log", d: "M400 36 H434" },
    // The log drops through the channel to the start of the second row.
    { from: "log", to: "cdc", d: "M521 62 V84 H69 V106" },
    { from: "cdc", to: "stream", d: "M134 132 H168" },
    { from: "stream", to: "search", d: "M210 160 V182 H75 V204" },
    { from: "stream", to: "cache", d: "M245 160 V200" },
    { from: "stream", to: "wh", d: "M280 160 V182 H433 V200" },
  ],
  narrow: {
    w: 340,
    h: 602,
    nodes: {
      app: { x: 26, y: 6, w: 288, h: 56 },
      db: { x: 26, y: 88, w: 288, h: 48 },
      log: { x: 26, y: 162, w: 288, h: 48 },
      cdc: { x: 26, y: 236, w: 288, h: 44 },
      stream: { x: 26, y: 306, w: 288, h: 56 },
      search: { x: 26, y: 388, w: 288, h: 44 },
      cache: { x: 26, y: 458, w: 288, h: 56 },
      wh: { x: 26, y: 540, w: 288, h: 56 },
    },
    edges: [null, null, null, null, null, { fromSide: "l", toSide: "l" }, { fromSide: "r", toSide: "r" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Consumer",
      label: "Pipeline",
      on: ["app", "db", "log", "cdc", "stream", "search", "cache", "wh"],
      caption:
        "Change Data Capture exposes source changes as a stream: a log-based connector reads committed changes from the database's replication or recovery machinery. Examples include PostgreSQL WAL logical decoding, MySQL binlog processing, and MongoDB oplog/change-stream mechanisms.",
    },
    {
      id: "search",
      group: "Consumer",
      label: "Search",
      on: ["app", "db", "log", "cdc", "stream", "search"],
      caption:
        "For order 9001, the indexer stores version 2 (paid), ignores version 2 when it arrives again, and rejects a delayed version 1. Comparing an authoritative per-order version handles both duplicate and out-of-order delivery.",
    },
    {
      id: "cache",
      group: "Consumer",
      label: "Cache",
      on: ["app", "db", "log", "cdc", "stream", "cache"],
      caption:
        "Cache invalidation is one of the derived uses CDC supports. The derived store can lag, connectors can stop, and events may be delivered more than once.",
    },
    {
      id: "wh",
      group: "Consumer",
      label: "Warehouse",
      on: ["app", "db", "log", "cdc", "stream", "wh"],
      caption:
        "Warehouse ETL reads the same committed changes. Ordering is usually scoped to a source log, key, or partition, not necessarily a single total order across all sources.",
    },
  ],
};

export default spec;
