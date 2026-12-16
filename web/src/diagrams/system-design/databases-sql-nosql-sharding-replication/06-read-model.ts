/**
 * Replaces the denormalized read-model flowchart (concepts.md
 * "Denormalization: store the answer shape ahead of time"). Two rows: the top
 * row builds the precomputed rows, the bottom row reads them. Captions quote
 * the section's opening (thousands of joins per second) and its order-list
 * example, (9001, 30, Ana) then (9001, 30, Anya). The precomputed rows are the
 * store the figure is about. Phones stack the chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/06-read-model",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Store the answer shape ahead of time",
  source: { kind: "mermaid", hash: "27f8f13595188990", heading: "Denormalization: store the answer shape ahead of time" },
  w: 432,
  h: 156,
  nodes: [
    { id: "truth", x: 4, y: 10, w: 174, h: 44, lines: ["Authoritative records"] },
    { id: "build", x: 218, y: 4, w: 190, h: 56, lines: ["Application logic,", "materialized view, or CDC"] },
    { id: "feed", x: 4, y: 100, w: 180, h: 52, shape: "store", lines: ["Precomputed feed rows"] },
    { id: "read", x: 224, y: 104, w: 204, h: 44, lines: ["Fast read with fewer joins"] },
  ],
  edges: [
    { from: "truth", to: "build", d: "M178 32 H216" },
    // The row end drops through the channel to the next row's first box.
    { from: "build", to: "feed", d: "M313 60 V80 H94 V98" },
    { from: "feed", to: "read", d: "M184 126 H222" },
  ],
  narrow: "stack",
  initial: "build",
  modes: [
    {
      id: "build",
      group: "Follow",
      label: "Precompute",
      on: ["truth", "build", "feed"],
      caption:
        "If joining posts, authors, and follows repeats thousands of times per second, precomputing a read model can be worthwhile. Application logic, a materialized view, or CDC builds those rows.",
    },
    {
      id: "read",
      group: "Follow",
      label: "Read",
      on: ["feed", "read"],
      caption:
        "The shop's order-list page can read (9001, 30, Ana) as one stored row and skip the join. After a rename, that row must become (9001, 30, Anya) if it promises the current name.",
    },
  ],
};

export default spec;
