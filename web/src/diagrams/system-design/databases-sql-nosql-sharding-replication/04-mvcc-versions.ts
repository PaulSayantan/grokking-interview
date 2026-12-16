/**
 * Replaces the MVCC version flowchart (concepts.md "Isolation controls what
 * concurrent work may see"). Two rows: the earlier snapshot keeps reading V1,
 * the writer's V2 reaches a later snapshot. Captions quote the MVCC sentence
 * before the figure and the section's report example (₹100, then ₹70). Phones
 * stack the four boxes; V1 → writer takes the right gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/04-mvcc-versions",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Readers use different versions",
  source: { kind: "mermaid", hash: "fd340e7f7c482d05", heading: "Isolation controls what concurrent work may see" },
  w: 448,
  h: 140,
  nodes: [
    { id: "old", x: 24, y: 4, w: 110, h: 44, lines: ["Version V1"] },
    { id: "reader", x: 200, y: 4, w: 204, h: 44, lines: ["Earlier snapshot reads V1"] },
    { id: "writer", x: 4, y: 92, w: 150, h: 44, lines: ["Writer creates V2"] },
    { id: "new", x: 200, y: 92, w: 244, h: 44, lines: ["Later eligible snapshot reads V2"] },
  ],
  edges: [
    { from: "old", to: "reader", d: "M134 26 H198" },
    { from: "old", to: "writer", d: "M79 48 V90" },
    { from: "writer", to: "new", d: "M154 114 H198" },
  ],
  narrow: "stack",
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Follow",
      label: "Both versions",
      on: ["old", "reader", "writer", "new"],
      caption:
        "With MVCC, the engine keeps several row versions, so a reader can use an appropriate snapshot while writes create newer versions.",
    },
    {
      id: "earlier",
      group: "Follow",
      label: "Earlier snapshot",
      on: ["old", "reader"],
      caption:
        "A report starts while Ana's balance is ₹100. A transaction-level snapshot can keep showing the report ₹100 after the checkout commits ₹70.",
    },
    {
      id: "later",
      group: "Follow",
      label: "After the write",
      on: ["old", "writer", "new"],
      caption:
        "The checkout commits ₹70 as a newer version, and a later eligible snapshot sees ₹70. The newer write does not need to erase the older version immediately.",
    },
  ],
};

export default spec;
