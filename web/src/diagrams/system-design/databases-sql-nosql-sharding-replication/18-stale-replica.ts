/**
 * Replaces the stale-read sequence for the checkout (concepts.md "What a stale
 * replica shows the user"). Captions use the section's lag definition, its
 * read-your-writes row ("changes a name, reloads, and sees the old name") and
 * its LSN paragraph; the P17 / P16 paragraph under the figure is not repeated.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "databases-sql-nosql-sharding-replication/18-stale-replica",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sequence",
  title: "A stale replica shows Ana the old order status",
  source: { kind: "mermaid", hash: "0fffd236fef4a7f9", heading: "What a stale replica shows the user" },
  participants: [
    { id: "a", label: "Ana" },
    { id: "p", label: "Primary" },
    { id: "r", label: "Async read replica" },
  ],
  intro:
    "Replication lag is the delay between a primary change and its visibility on a follower. It can be milliseconds or seconds in ordinary operation and much longer during backlogs or failure.",
  steps: [
    {
      from: "a",
      to: "p",
      label: "Complete checkout for order 9001",
      caption: "Ana completes checkout for order 9001 on the primary.",
    },
    {
      from: "p",
      to: "a",
      label: "Committed, order is paid",
      reply: true,
      caption: "The primary commits the change and tells Ana the order is paid.",
    },
    {
      from: "a",
      to: "r",
      label: "Read order 9001",
      caption: "Her next read of order 9001 goes to an asynchronous read replica.",
    },
    {
      from: "r",
      to: "a",
      label: "Created, update has not arrived",
      reply: true,
      caption:
        "The replica has not applied the update, so it still shows created. This breaks read-your-writes, like a user who changes a name, reloads, and sees the old name.",
    },
    {
      from: "p",
      to: "r",
      label: "Replicate and apply the paid status",
      caption:
        "The paid status arrives only afterwards. A dependent read should go to the primary, or to a replica that has applied at least the write's LSN.",
    },
  ],
};

export default spec;
