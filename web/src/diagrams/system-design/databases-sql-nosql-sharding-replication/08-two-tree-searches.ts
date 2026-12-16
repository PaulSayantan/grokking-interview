/**
 * Replaces the secondary-to-clustered lookup flowchart (concepts.md
 * "Clustered, secondary, and covering indexes"). A static chain in two rows,
 * one per tree search: the secondary email index, then the clustered primary
 * index. Detail lines carry the section's example (ana@example.com, primary
 * key 42, the full user row). The caption quotes the paragraph before the
 * figure, not the covering-index paragraph after it. Phones stack the chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/08-two-tree-searches",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "An email lookup can take two tree searches",
  source: { kind: "mermaid", hash: "33988cdf1a3366b1", heading: "Clustered, secondary, and covering indexes" },
  w: 470,
  h: 160,
  nodes: [
    { id: "email", x: 4, y: 4, w: 214, h: 56, lines: ["Find email in secondary index", "ana@example.com"] },
    { id: "pk", x: 258, y: 4, w: 150, h: 56, lines: ["Obtain primary key", "user_id 42"] },
    { id: "clustered", x: 4, y: 100, w: 222, h: 56, lines: ["Look up row 42", "in the clustered primary index"] },
    { id: "address", x: 266, y: 100, w: 200, h: 56, lines: ["Read the required address", "from the full user row"] },
  ],
  edges: [
    { from: "email", to: "pk", d: "M218 32 H256" },
    // The row end drops through the channel to the second search.
    { from: "pk", to: "clustered", d: "M333 60 V80 H115 V98" },
    { from: "clustered", to: "address", d: "M226 128 H264" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "lookup",
      label: "Address lookup",
      on: ["email", "pk", "clustered", "address"],
      caption:
        "A secondary index stores another searchable key plus a row locator; in InnoDB, that locator is the primary key. Looking up an email and then fetching an unindexed address can therefore require two tree searches.",
    },
  ],
};

export default spec;
