/**
 * Replaces the three-way replication-format flowchart (concepts.md "Compare
 * the four formats"; row and logical share one branch, as in the source). One
 * mode per format; captions combine that format's row of the comparison table
 * with the section's "For Ana's rename" contents (user 42, Ana to Anya). The
 * nondeterminism paragraph right after the figure is left to the page.
 * Laid out left to right so each format keeps its full label on one detail
 * line; phones put the change on top and feed the three formats from a rail.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/37-log-formats",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "What travels for one database change",
  source: { kind: "mermaid", hash: "16f26b28af35ce1c", heading: "Compare the four formats" },
  w: 470,
  h: 224,
  nodes: [
    { id: "change", x: 4, y: 90, w: 164, h: 44, shape: "pill", lines: ["One database change"] },
    { id: "statement", x: 220, y: 6, w: 246, h: 56, lines: ["Statement", "replay the instruction"] },
    { id: "row", x: 220, y: 84, w: 246, h: 56, lines: ["Row or logical", "apply the resulting record changes"] },
    { id: "physical", x: 220, y: 162, w: 246, h: 56, lines: ["Physical", "replay storage recovery records"] },
  ],
  edges: [
    { from: "change", to: "statement" },
    { from: "change", to: "row" },
    { from: "change", to: "physical" },
  ],
  narrow: {
    w: 340,
    h: 294,
    nodes: {
      change: { x: 88, y: 6, w: 164, h: 44 },
      statement: { x: 60, y: 76, w: 246, h: 56 },
      row: { x: 60, y: 154, w: 246, h: 56 },
      physical: { x: 60, y: 232, w: 246, h: 56 },
    },
    edges: [{ d: "M88 28 H40 V104 H58" }, { d: "M88 28 H40 V182 H58" }, { d: "M88 28 H40 V260 H58" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Format",
      label: "All formats",
      on: ["change", "statement", "row", "physical"],
      caption:
        "Replication formats differ in what they send: the instruction, the resulting row change, or storage-level recovery information.",
    },
    {
      id: "statement",
      group: "Format",
      label: "Statement",
      on: ["change", "statement"],
      caption:
        "For Ana's rename, the receiver runs UPDATE users SET current_name = 'Anya' WHERE user_id = 42. Replay must reproduce the original effects, including nondeterminism and ordering.",
    },
    {
      id: "row",
      group: "Format",
      label: "Row or logical",
      on: ["change", "row"],
      caption:
        "The receiver learns that user 42 changed from Ana to Anya; logical decoding identifies the user and changed fields for a subscriber. A statement affecting millions of rows can generate millions of row events.",
    },
    {
      id: "physical",
      group: "Format",
      label: "Physical",
      on: ["change", "physical"],
      caption:
        "The receiver applies recovery records for the affected physical data and index pages, which needs a compatible physical layout. A search indexer cannot treat them as a ready-made UserRenamed business event.",
    },
  ],
};

export default spec;
