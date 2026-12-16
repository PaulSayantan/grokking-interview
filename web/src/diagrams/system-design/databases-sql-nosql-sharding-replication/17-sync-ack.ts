/**
 * Replaces the synchronous-replication sequence (concepts.md "Sync: wait for a
 * specified replica condition"). Step captions use the section's milestone
 * list (receipt, durable storage, application), the async contrast from the
 * section above, and the "designated subset" and "fall back to async" lines
 * from later in the section.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "databases-sql-nosql-sharding-replication/17-sync-ack",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sequence",
  title: "Sync: the leader acknowledges after the required follower confirms",
  source: { kind: "mermaid", hash: "07115c8133f025a3", heading: "Sync: wait for a specified replica condition" },
  participants: [
    { id: "c", label: "Client" },
    { id: "l", label: "Leader" },
    { id: "f", label: "Required follower" },
  ],
  intro:
    "With synchronous replication, acknowledgement waits for a defined condition at one or more replicas. That condition might be receipt, durable log flush, or application of the change.",
  steps: [
    { from: "c", to: "l", label: "Write", caption: "The client sends a write to the leader." },
    {
      kind: "note",
      over: ["l"],
      text: "Satisfy the local commit policy",
      caption:
        "The leader first satisfies its own local commit policy. With asynchronous replication it could acknowledge here and replicate in the background.",
    },
    {
      from: "l",
      to: "f",
      label: "Replicate log records",
      caption:
        "The leader replicates log records to the required follower. Many systems wait for a designated subset, such as one synchronous standby or a quorum, while other followers remain asynchronous.",
    },
    {
      from: "f",
      to: "l",
      label: "Confirm the configured replication condition",
      reply: true,
      caption:
        "The follower confirms the configured condition. Receipt, durable storage, and application are separate milestones; a guarantee that waits for one does not automatically wait for all three.",
    },
    {
      from: "l",
      to: "c",
      label: "Acknowledge after the required confirmations",
      reply: true,
      caption:
        "Only then does the leader acknowledge, so remote confirmation is on the write path. Some configurations fall back to async behavior when the required replica is unavailable.",
    },
  ],
};

export default spec;
