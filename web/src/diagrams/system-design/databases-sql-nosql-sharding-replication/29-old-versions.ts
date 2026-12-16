/**
 * Replaces the row-version flowchart (concepts.md "Where the old versions
 * live"). The version details (Ana by transaction 100, Anya by transaction
 * 110) come from the section's "For Ana's rename" table; captions quote the
 * section's opening and that worked example. The two branches are the two
 * snapshots: the old one (left) still needs V1, the newer one (right) sees V2.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/29-old-versions",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A row version lives until no snapshot needs it",
  source: { kind: "mermaid", hash: "c56f8e205e8e0fb3", heading: "Where the old versions live" },
  w: 506,
  h: 240,
  nodes: [
    { id: "v1", x: 137, y: 6, w: 232, h: 56, lines: ["Older row version V1", "Ana · created by transaction 100"] },
    { id: "v2", x: 262, y: 96, w: 240, h: 56, lines: ["Update creates row version V2", "Anya · created by transaction 110"] },
    { id: "new", x: 293, y: 178, w: 178, h: 56, lines: ["Later eligible snapshot", "sees V2"] },
    { id: "old", x: 44, y: 96, w: 134, h: 56, lines: ["Earlier snapshot", "may still need V1"] },
    { id: "cleanup", x: 4, y: 178, w: 214, h: 56, lines: ["Reclaim V1 only after", "no relevant snapshot needs it"] },
  ],
  edges: [
    { from: "v1", to: "old", d: "M160 62 V94" },
    { from: "v1", to: "v2", d: "M340 62 V94" },
    { from: "v2", to: "new" },
    { from: "old", to: "cleanup" },
  ],
  // Phones: one column in node order (V1, V2, newer snapshot, old snapshot, cleanup);
  // V1 → old snapshot is the one skip edge and takes the right gutter.
  narrow: "stack",
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Follow",
      label: "Both snapshots",
      on: ["v1", "v2", "new", "old", "cleanup"],
      caption:
        "MVCC retains older versions so readers can see the versions allowed by their snapshot. Writers can create newer versions at the same time.",
    },
    {
      id: "old",
      group: "Follow",
      label: "Old snapshot",
      on: ["v1", "old"],
      caption:
        "Assume transaction 100 committed before a report began. The report's old snapshot can still need V1, which holds the name Ana.",
    },
    {
      id: "new",
      group: "Follow",
      label: "New snapshot",
      on: ["v1", "v2", "new"],
      caption: "Transaction 110 commits later and creates V2, which holds Anya. A newer snapshot can see V2.",
    },
    {
      id: "cleanup",
      group: "Follow",
      label: "Cleanup",
      on: ["v1", "old", "cleanup"],
      caption:
        "Cleanup must not remove V1 while the old report may read it. MVCC does not make history free: retained versions cost storage, cache capacity, and cleanup work.",
    },
  ],
};

export default spec;
