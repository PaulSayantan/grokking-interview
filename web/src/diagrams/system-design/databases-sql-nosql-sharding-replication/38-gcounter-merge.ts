/**
 * Replaces the grow-only counter merge (concepts.md "Four ways to settle a
 * conflict", the CRDT part). Three steps: local increments, merge by maximum,
 * displayed total. Captions quote the sentences that introduce the figure and
 * the G-Counter row of the section's shop table; the commutative / associative
 * / idempotent paragraph right after the figure is left to the page. The
 * figure is narrower than a phone, so the phone layout is the same, centred.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/38-gcounter-merge",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A grow-only counter merges by maximum",
  source: { kind: "mermaid", hash: "937e99fea74b847a", heading: "Four ways to settle a conflict" },
  w: 320,
  h: 320,
  nodes: [
    { id: "a", x: 4, y: 6, w: 136, h: 56, lines: ["A increments", "locally: A=1, B=0"] },
    { id: "b", x: 180, y: 6, w: 136, h: 56, lines: ["B increments", "locally: A=0, B=1"] },
    { id: "merge", x: 75, y: 102, w: 170, h: 56, lines: ["Merge each component", "using maximum"] },
    { id: "state", x: 95, y: 184, w: 130, h: 56, lines: ["Merged state", "A=1, B=1"] },
    { id: "total", x: 82, y: 266, w: 156, h: 48, tone: "ok", lines: ["Displayed total is 2"] },
  ],
  edges: [
    { from: "a", to: "merge", d: "M110 62 V100" },
    { from: "b", to: "merge", d: "M210 62 V100" },
    { from: "merge", to: "state" },
    { from: "state", to: "total" },
  ],
  narrow: {
    w: 340,
    h: 320,
    nodes: {
      a: { x: 14, y: 6, w: 136, h: 56 },
      b: { x: 190, y: 6, w: 136, h: 56 },
      merge: { x: 85, y: 102, w: 170, h: 56 },
      state: { x: 105, y: 184, w: 130, h: 56 },
      total: { x: 92, y: 266, w: 156, h: 48 },
    },
    edges: [{ d: "M120 62 V100" }, { d: "M220 62 V100" }, null, null],
  },
  initial: "total",
  modes: [
    {
      id: "local",
      group: "Step",
      label: "Increment",
      on: ["a", "b"],
      caption: "Each replica increments its own component. A records A=1, B=0; B records A=0, B=1.",
    },
    {
      id: "merge",
      group: "Step",
      label: "Merge",
      on: ["a", "b", "merge", "state"],
      caption: "Merge takes the maximum observed value for each component, so the merged state is A=1, B=1.",
    },
    {
      id: "total",
      group: "Step",
      label: "Total",
      on: ["a", "b", "merge", "state", "total"],
      caption:
        "The displayed total is the sum, 2. In the shop, two regions each add one mug view, and merging their component maxima preserves a total of two.",
    },
  ],
};

export default spec;
