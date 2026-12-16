/**
 * Replaces the normalized blog join flowchart (concepts.md "Normalization:
 * make one place authoritative"). A static figure: two tables meet at one
 * join. The caption quotes the paragraph before the figure. Phones stack it;
 * authors → join is the one skip edge and takes the right gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/05-normalized-join",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Each post refers to its author by ID",
  source: { kind: "mermaid", hash: "01ac94ab3b057714", heading: "Normalization: make one place authoritative" },
  w: 414,
  h: 224,
  nodes: [
    { id: "authors", x: 4, y: 4, w: 180, h: 56, lines: ["authors", "author_id, current_name"] },
    { id: "posts", x: 226, y: 4, w: 184, h: 56, lines: ["posts", "post_id, author_id, body"] },
    { id: "join", x: 127, y: 98, w: 160, h: 44, lines: ["Join using author_id"] },
    { id: "page", x: 74, y: 176, w: 266, h: 44, shape: "pill", lines: ["Post with the author's current name"] },
  ],
  edges: [
    { from: "authors", to: "join", d: "M94 60 V120 H125" },
    { from: "posts", to: "join", d: "M318 60 V120 H289" },
    { from: "join", to: "page", d: "M207 142 V174" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "join",
      label: "Join",
      on: ["authors", "posts", "join", "page"],
      caption:
        "A normalized blog stores authors and posts separately, and each post refers to its author by ID. A query joins them when it needs the author's current name.",
    },
  ],
};

export default spec;
