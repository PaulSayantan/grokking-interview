/**
 * Replaces the on-call doctors sequence (concepts.md "Linearizability versus
 * serializability"). No alt block: two transactions read the same starting
 * state, each turns off its own row, and the closing note says what happens
 * if both commit. Captions use the section's opening paragraph and its
 * serializability paragraph (serial order, write skew); the linearizability
 * definition right after the figure is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "cap-theorem-and-consistency/07-write-skew",
  topic: "cap-theorem-and-consistency",
  family: "sequence",
  title: "Write skew: both doctors go off call",
  source: { kind: "mermaid", hash: "f159e9370f4e3f1f", heading: "Linearizability versus serializability" },
  participants: [
    { id: "a", label: "Doctor A", detail: "transaction" },
    { id: "d", label: "Database" },
    { id: "b", label: "Doctor B", detail: "transaction" },
  ],
  intro:
    "Two doctors are on call, and the hospital requires at least one to remain. Each doctor reads both rows, sees two doctors on duty, and turns off only their own row.",
  steps: [
    { from: "a", to: "d", label: "Read on-call rows", caption: "Doctor A's transaction reads both on-call rows." },
    {
      from: "d",
      to: "a",
      label: "A and B are on call",
      reply: true,
      caption: "A sees two doctors on duty. The read can be current at the time it occurs.",
    },
    { from: "b", to: "d", label: "Read on-call rows", caption: "Doctor B's transaction reads the same rows." },
    {
      from: "d",
      to: "b",
      label: "A and B are on call",
      reply: true,
      caption: "B also sees two doctors on duty: both transactions act on the same starting state.",
    },
    { from: "a", to: "d", label: "Set A off call", caption: "Doctor A turns off only their own row." },
    {
      from: "b",
      to: "d",
      label: "Set B off call",
      caption:
        "Doctor B does the same. In any serial order of the two transactions, the second doctor would have seen one left on call.",
    },
    {
      kind: "note",
      over: ["a", "b"],
      text: "If both commit, nobody is on call",
      tone: "bad",
      caption:
        "The final state breaks the rule, so both doctors leaving violates serializability. The anomaly is called write skew.",
    },
  ],
};

export default spec;
