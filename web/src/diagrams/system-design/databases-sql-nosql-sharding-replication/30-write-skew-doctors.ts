/**
 * Replaces the two-doctors write-skew sequence (concepts.md "Trace write skew
 * with two doctors"). The intro quotes the section's rule; step captions use
 * the section's own sentences and the anomaly definition from "The anomaly
 * ladder". The paragraph right after the figure (snapshot isolation lets both
 * commit) is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "databases-sql-nosql-sharding-replication/30-write-skew-doctors",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sequence",
  title: "Write skew: both doctors go off call",
  source: { kind: "mermaid", hash: "e5cbb7879a04a9b3", heading: "Trace write skew with two doctors" },
  participants: [
    { id: "a", label: "Alice's transaction" },
    { id: "d", label: "Database snapshots" },
    { id: "b", label: "Bob's transaction" },
  ],
  intro:
    'The rule is "at least one doctor must remain on call," and Alice and Bob are both on call. Each transaction checks that someone else is available before taking its own doctor off call.',
  steps: [
    {
      from: "a",
      to: "d",
      label: "Read Alice on call and Bob on call",
      caption: "Both transactions read both people. Alice's transaction sees Bob on call, so someone else is available.",
    },
    {
      from: "b",
      to: "d",
      label: "Read Alice on call and Bob on call",
      caption: "Bob's transaction makes the same check from its own snapshot and also sees both doctors on call.",
    },
    {
      from: "a",
      to: "d",
      label: "Set Alice off call",
      caption: "Each transaction changes only its own person: Alice's transaction takes Alice off call.",
    },
    {
      from: "b",
      to: "d",
      label: "Set Bob off call",
      caption:
        "Bob's transaction takes Bob off call. A serial execution could not do this: the second transaction would see the first doctor already off call and refuse.",
    },
    {
      kind: "note",
      over: ["a", "b"],
      text: "Different rows were written",
      caption:
        "The classic doctors example makes the two different rows easy to see. This is the same pattern as the shop's approver rule.",
    },
    {
      kind: "note",
      over: ["d"],
      text: "Both commits would leave nobody on call",
      tone: "bad",
      caption:
        "Write skew: transactions update different rows but jointly violate a rule over the rows they read. A stable snapshot is weaker than serializable execution.",
    },
  ],
};

export default spec;
