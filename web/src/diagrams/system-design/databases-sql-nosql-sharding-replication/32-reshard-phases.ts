/**
 * Replaces the copy → verify → move reads → move writes → retire chain
 * (concepts.md "Follow copy, verify, read movement, and write movement").
 * Two rows read left to right; the row end drops through the channel to the
 * next row, as in caching-and-cdn/02. Each phase mode lights the phases done
 * so far; captions use the section's per-phase paragraphs and its tenant 7 /
 * order 9001 example (the copy paragraph right after the figure is left to the
 * page). Phones stack the chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/32-reshard-phases",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Online resharding, phase by phase",
  source: { kind: "mermaid", hash: "e3626f30b2d59f66", heading: "Follow copy, verify, read movement, and write movement" },
  w: 588,
  h: 196,
  nodes: [
    { id: "copy", x: 4, y: 8, w: 150, h: 72, lines: ["Copy", "snapshot and stream", "ongoing changes"] },
    { id: "verify", x: 190, y: 8, w: 186, h: 72, lines: ["Verify", "compare equivalent source", "and target states"] },
    { id: "reads", x: 412, y: 16, w: 172, h: 56, lines: ["Move reads", "canary eligible traffic"] },
    { id: "writes", x: 4, y: 120, w: 172, h: 72, lines: ["Move writes", "fence old ownership and", "complete catch-up"] },
    {
      id: "retire",
      x: 212,
      y: 120,
      w: 180,
      h: 72,
      lines: ["Retire the old layout", "after validation and the", "rollback window"],
    },
  ],
  edges: [
    { from: "copy", to: "verify" },
    { from: "verify", to: "reads" },
    // The row end drops through the channel to the next row's first box.
    { from: "reads", to: "writes", d: "M498 72 V100 H90 V118" },
    { from: "writes", to: "retire" },
  ],
  narrow: "stack",
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Show",
      label: "Overview",
      on: ["copy", "verify", "reads", "writes", "retire"],
      caption:
        "This is a conceptual sequence. Some migrations move writes before general reads or use a different staging order; the invariants at each step matter more than one universal list of phases.",
    },
    {
      id: "copy",
      group: "Phase",
      label: "Copy",
      on: ["copy"],
      caption:
        "Backfill reads order 9001 at version 1 while live traffic changes it to version 2, paid. The destination must keep version 2: the copy that arrived last is not necessarily the newest.",
    },
    {
      id: "verify",
      group: "Phase",
      label: "Verify",
      on: ["copy", "verify"],
      caption:
        "A shadow read might ask both layouts for Ana's order 9001 at the same checkpoint. A matching total row count alone is insufficient: the new layout could have one missing order and one duplicate.",
    },
    {
      id: "reads",
      group: "Phase",
      label: "Move reads",
      on: ["copy", "verify", "reads"],
      caption:
        "Canary a fraction of traffic behind a flag. Reads from the new layout are safe only under the promised freshness and consistency rules while writes still enter the old layout.",
    },
    {
      id: "writes",
      group: "Phase",
      label: "Move writes",
      on: ["copy", "verify", "reads", "writes"],
      caption:
        "Transfer authority: drain or redirect old in-flight writes, establish the final log position, and apply it at the destination. Old owners must not keep acknowledging independent changes.",
    },
    {
      id: "retire",
      group: "Phase",
      label: "Retire",
      on: ["copy", "verify", "reads", "writes", "retire"],
      caption:
        "Retire the old layout only after validation and the rollback window. Once only the new layout receives writes, reverting requires reverse synchronization or another safe handoff.",
    },
  ],
};

export default spec;
