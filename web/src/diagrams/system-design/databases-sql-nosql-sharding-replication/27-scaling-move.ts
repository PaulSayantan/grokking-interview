/**
 * Replaces the scaling-move decision flowchart (concepts.md "Match the scaling
 * move to the bottleneck"). The question sits left and the three moves stack
 * on the right, so each long edge label lies on its own horizontal run. One
 * mode per binding limit; captions come from the two paragraphs above the
 * figure, the section's opening and the "Apply the ladder" paragraph. Phones:
 * three stepped rails on the left, each label beside the drop into its move.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/27-scaling-move",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Match the scaling move to the binding limit",
  source: { kind: "mermaid", hash: "48bc4b1aab069029", heading: "Match the scaling move to the bottleneck" },
  w: 660,
  h: 278,
  nodes: [
    { id: "limit", x: 4, y: 46, w: 186, h: 44, shape: "pill", lines: ["A measured limit appears"] },
    { id: "type", x: 4, y: 112, w: 186, h: 56, shape: "decision", lines: ["Which resource or", "guarantee is binding?"] },
    { id: "reads", x: 480, y: 6, w: 160, h: 68, lines: ["Tune queries, cache,", "add replicas, or", "build a read model"] },
    { id: "shard", x: 480, y: 112, w: 164, h: 56, lines: ["Scale up or partition", "data and traffic"] },
    { id: "tx", x: 480, y: 206, w: 176, h: 68, lines: ["Choose a suitable", "distributed transaction", "system"] },
  ],
  edges: [
    { from: "limit", to: "type", d: "M97 90 V110" },
    { from: "type", to: "reads", label: "Read work", d: "M190 128 H220 V40 H478", lx: 349, ly: 34 },
    { from: "type", to: "shard", label: "Independent write or storage capacity", d: "M190 140 H478", lx: 352, ly: 134 },
    { from: "type", to: "tx", label: "Transactions across distributed data", d: "M190 152 H220 V240 H478", lx: 349, ly: 234 },
  ],
  narrow: {
    w: 340,
    h: 458,
    nodes: {
      limit: { x: 77, y: 4, w: 186, h: 44 },
      type: { x: 26, y: 72, w: 288, h: 56 },
      reads: { x: 82, y: 172, w: 232, h: 68 },
      shard: { x: 82, y: 284, w: 232, h: 56 },
      tx: { x: 82, y: 384, w: 232, h: 68 },
    },
    edges: [
      { d: "M170 48 V70" },
      { d: "M68 128 V150 H90 V170", lx: 97, ly: 165, lanchor: "start" },
      { d: "M54 128 V262 H90 V282", lx: 97, ly: 277, lanchor: "start" },
      { d: "M40 128 V362 H90 V382", lx: 97, ly: 377, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Binding limit",
      label: "All moves",
      on: ["limit", "type", "reads", "shard", "tx"],
      caption:
        "Start with the simplest database that can satisfy the important queries and invariants. Add another mechanism when a measured constraint explains why it is needed.",
    },
    {
      id: "reads",
      group: "Binding limit",
      label: "Read work",
      on: ["limit", "type", "reads"],
      caption:
        "For repeated reads, caching may remove most requests. Read replicas add capacity for queries allowed to lag, and denormalized read models can eliminate repeated joins or aggregations.",
    },
    {
      id: "shard",
      group: "Binding limit",
      label: "Writes or storage",
      on: ["limit", "type", "shard"],
      caption:
        "For writes, first reduce unnecessary work and consider a larger primary. If independent order writes exceed the measured primary capacity, evaluate sharding; more read replicas do not directly fix that.",
    },
    {
      id: "tx",
      group: "Binding limit",
      label: "Transactions",
      on: ["limit", "type", "tx"],
      caption:
        "Distributed SQL can manage that distribution while retaining cross-shard transactions, at a coordination cost. Consider it if the required transactions must operate at that distributed scale.",
    },
  ],
};

export default spec;
