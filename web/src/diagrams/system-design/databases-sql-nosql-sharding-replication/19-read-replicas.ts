/**
 * Replaces the read-replica routing flowchart (concepts.md "Read replicas and
 * read scaling"). The router sits left; the primary and both replicas stack in
 * a column so every long edge label lies on a straight run. Modes split the
 * routes the labels name; captions come from "Route according to freshness"
 * (Ana's confirmation page, the daily report) and "Understand what capacity
 * is added" (the one-primary write ceiling). Phones: the two lag-tolerant
 * reads take the side gutters past the primary.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/19-read-replicas",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Route each read by its freshness need",
  source: { kind: "mermaid", hash: "24faee78661dd667", heading: "Read replicas and read scaling" },
  w: 580,
  h: 244,
  nodes: [
    { id: "app", x: 4, y: 94, w: 190, h: 56, shape: "pill", lines: ["Application", "or database-aware router"] },
    { id: "primary", x: 380, y: 6, w: 130, h: 48, shape: "store", lines: ["Primary"] },
    { id: "a", x: 380, y: 98, w: 130, h: 48, shape: "store", lines: ["Read replica A"] },
    { id: "b", x: 380, y: 190, w: 130, h: 48, shape: "store", lines: ["Read replica B"] },
  ],
  edges: [
    { from: "app", to: "primary", label: "Writes and freshness-sensitive reads", d: "M99 94 V30 H378", lx: 238, ly: 24 },
    { from: "app", to: "a", label: "Reads allowed to lag", d: "M194 122 H378", lx: 287, ly: 116 },
    { from: "app", to: "b", label: "Reads allowed to lag", d: "M99 150 V214 H378", lx: 238, ly: 208 },
    { from: "primary", to: "a", label: "Replicate writes", d: "M425 54 V96", lx: 432, ly: 79, lanchor: "start" },
    // B sits under A, so this copy runs down the right gutter.
    { from: "primary", to: "b", label: "Replicate writes", d: "M510 30 H570 V214 H512", lx: 566, ly: 122, lrot: true },
  ],
  narrow: {
    w: 340,
    h: 278,
    nodes: {
      app: { x: 26, y: 4, w: 288, h: 48 },
      primary: { x: 34, y: 108, w: 272, h: 48 },
      a: { x: 34, y: 224, w: 124, h: 48 },
      b: { x: 182, y: 224, w: 124, h: 48 },
    },
    edges: [
      { d: "M50 52 V106", lx: 57, ly: 84, lanchor: "start" },
      { d: "M26 28 H14 V248 H32", lx: 25, ly: 150, lrot: true },
      { d: "M314 28 H326 V248 H308", lx: 322, ly: 150, lrot: true },
      { d: "M60 156 V222", lx: 67, ly: 182, lanchor: "start" },
      { d: "M280 156 V222", lx: 273, ly: 204, lanchor: "end" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Route",
      label: "Both routes",
      on: ["app", "primary", "a", "b"],
      caption:
        "A read replica is a replicated database copy used for reads. It is often asynchronous, though replication and read policies vary by product.",
    },
    {
      id: "write",
      group: "Route",
      label: "Writes",
      on: ["app", "primary", "a", "b"],
      edges: [0, 3, 4],
      caption:
        "Every write goes to the primary, and each replica must still receive and apply its write stream. Replicas do not raise the one-primary write ceiling.",
    },
    {
      id: "fresh",
      group: "Route",
      label: "Fresh read",
      on: ["app", "primary"],
      caption:
        "Reads after a user's update may need the primary. Ana's confirmation page should see order 9001 as paid, so that read goes to a fresh source.",
    },
    {
      id: "lag",
      group: "Route",
      label: "Lagging read",
      on: ["app", "a", "b"],
      caption:
        "A daily report counting yesterday's completed orders may tolerate some lag and use a replica. The SQL verb is the same; the freshness need is different.",
    },
  ],
};

export default spec;
