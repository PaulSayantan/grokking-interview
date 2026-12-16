/**
 * Replaces the write-cutover handoff (concepts.md "Where it breaks: the write
 * cutover"). The source participant "Router or migration controller" is too
 * long for a column header, so it reads "Migration controller / or router".
 * Step captions walk the section's own handoff example: epoch 7, checkpoint
 * 540, epoch 8. The paragraph right after the figure (write freeze, fencing,
 * log barriers) is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "databases-sql-nosql-sharding-replication/33-write-cutover",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sequence",
  title: "The write cutover: fence, drain, apply, activate",
  source: { kind: "mermaid", hash: "2ef95873a9cdfc90", heading: "Where it breaks: the write cutover" },
  participants: [
    { id: "r", label: "Migration controller", detail: "or router" },
    { id: "o", label: "Old owner" },
    { id: "n", label: "New owner" },
  ],
  intro:
    'Suppose CDC lag reaches zero, and immediately afterward a writer sends another update to the old shard. "Lag is zero" is an observation, not an ownership-transfer protocol.',
  steps: [
    {
      from: "r",
      to: "o",
      label: "Fence new writes for the affected range",
      caption: "Imagine the old owner uses epoch 7. The handoff starts by fencing new writes for the affected range.",
    },
    {
      from: "o",
      to: "r",
      label: "Drain accepted writes and report final position P",
      reply: true,
      caption: "The old owner drains accepted work and reports its final position, here checkpoint 540.",
    },
    {
      from: "r",
      to: "n",
      label: "Apply all changes through P",
      caption: "The new owner applies all changes through checkpoint 540.",
    },
    {
      from: "n",
      to: "r",
      label: "Caught up and verified",
      reply: true,
      caption: "The new owner reports that it is caught up and verified. Keep a rollback plan while verifying the new owner.",
    },
    {
      from: "r",
      to: "n",
      label: "Activate the new ownership epoch",
      caption: "Only after applying through 540 does the new owner activate epoch 8.",
    },
    {
      kind: "note",
      over: ["o"],
      text: "Reject or forward requests using the old epoch",
      tone: "warn",
      caption:
        "A late epoch-7 request must be rejected or forwarded under the handoff protocol. Otherwise that request can create a new untracked write behind the migration.",
    },
  ],
};

export default spec;
