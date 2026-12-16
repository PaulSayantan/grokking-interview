/**
 * Replaces the home-leader flowchart (concepts.md "Avoiding the conflict
 * entirely"). One path, so one mode: a static, neutral figure. The caption
 * quotes the paragraph before the figure; the fencing paragraph right after it
 * is left to the page. Phones: the two write sources stack and join on one
 * line into the home leader.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/39-home-leader",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "One write authority per record",
  source: { kind: "mermaid", hash: "0d0990237fe3c11a", heading: "Avoiding the conflict entirely" },
  w: 614,
  h: 122,
  nodes: [
    { id: "a", x: 4, y: 6, w: 160, h: 44, shape: "pill", lines: ["Writes from region A"] },
    { id: "b", x: 4, y: 72, w: 160, h: 44, shape: "pill", lines: ["Writes from region B"] },
    { id: "home", x: 208, y: 39, w: 218, h: 44, lines: ["Record's current home leader"] },
    { id: "copies", x: 470, y: 33, w: 140, h: 56, lines: ["Replicate", "the ordered result"] },
  ],
  edges: [
    { from: "a", to: "home", tf: 0.3 },
    { from: "b", to: "home", tf: 0.7 },
    { from: "home", to: "copies" },
  ],
  narrow: {
    w: 340,
    h: 290,
    nodes: {
      a: { x: 26, y: 6, w: 160, h: 44 },
      b: { x: 26, y: 72, w: 160, h: 44 },
      home: { x: 61, y: 158, w: 218, h: 44 },
      copies: { x: 100, y: 228, w: 140, h: 56 },
    },
    edges: [{ d: "M186 28 H214 V156" }, { d: "M186 94 H214 V156" }, null],
  },
  modes: [
    {
      id: "home",
      label: "Home leader",
      on: ["a", "b", "home", "copies"],
      caption:
        "Assign each record a home leader or home region and route its writes there. This is multi-leader at the system level while keeping one normal write authority per record.",
    },
  ],
};

export default spec;
