/**
 * Replaces the SSI rw-antidependency cycle (concepts.md "SSI: detect dangerous
 * dependency patterns"). The two edges keep the source's labels and are drawn
 * as one loop over the boxes (Alice → Bob) and one under them (Bob → Alice),
 * so each label sits on its own run. Modes light one dependency, then the
 * cycle; captions follow the section's rw-antidependency definition and its
 * retry paragraphs (the paragraph right after the figure is left to the page).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/31-ssi-cycle",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Each transaction would need to precede the other",
  source: { kind: "mermaid", hash: "ff31a473a0506ca9", heading: "SSI: detect dangerous dependency patterns" },
  w: 420,
  h: 150,
  nodes: [
    { id: "a", x: 30, y: 50, w: 140, h: 56, lines: ["Alice transaction"] },
    { id: "b", x: 250, y: 50, w: 140, h: 56, lines: ["Bob transaction"] },
  ],
  edges: [
    { from: "a", to: "b", label: "Read Bob before Bob changed it", d: "M100 50 V30 H320 V48", lx: 210, ly: 23 },
    { from: "b", to: "a", label: "Read Alice before Alice changed it", d: "M320 106 V126 H100 V108", lx: 210, ly: 141 },
  ],
  narrow: {
    w: 340,
    h: 150,
    nodes: {
      a: { x: 21, y: 50, w: 138, h: 56 },
      b: { x: 181, y: 50, w: 138, h: 56 },
    },
    edges: [
      { d: "M90 50 V30 H250 V48", lx: 170, ly: 23 },
      { d: "M250 106 V126 H90 V108", lx: 170, ly: 141 },
    ],
  },
  initial: "cycle",
  modes: [
    {
      id: "ab",
      group: "Dependency",
      label: "Alice before Bob",
      on: ["a", "b"],
      edges: [0],
      caption:
        "Alice's transaction reads Bob's row before Bob changes it. In a serial explanation of that observation, Alice must precede Bob.",
    },
    {
      id: "ba",
      group: "Dependency",
      label: "Bob before Alice",
      on: ["a", "b"],
      edges: [1],
      caption: "Bob's transaction reads Alice's row before Alice changes it, so Bob must precede Alice.",
    },
    {
      id: "cycle",
      group: "Dependency",
      label: "Cycle",
      on: ["a", "b"],
      edges: [0, 1],
      caption:
        "Those dependencies form a cycle: each would need to precede the other. A serialization failure (SQLSTATE 40001) means retrying the entire transaction with a new snapshot, including the decision-making reads.",
    },
  ],
};

export default spec;
