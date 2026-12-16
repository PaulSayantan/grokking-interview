/**
 * Replaces the read-your-writes timeline (concepts.md "Get more from one
 * primary"). Position 42 is the diagram's own replication position; captions
 * come from that section's replication-lag paragraph.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/49-replica-lag",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "A replica can miss your own write until it catches up",
  source: { kind: "mermaid", hash: "6fbe613fd1799b6b", heading: "Get more from one primary" },
  participants: [
    { id: "u", label: "User" },
    { id: "p", label: "Primary" },
    { id: "r", label: "Read replica" },
  ],
  intro:
    "Writes go through the primary, and each read replica copies its changes. Step through a profile change that a replica has not applied yet.",
  steps: [
    {
      from: "u",
      to: "p",
      label: "Update profile to Anya",
      caption: "You change your profile to “Anya.” Writes still go through the primary.",
    },
    {
      from: "p",
      to: "u",
      label: "Write committed at position 42",
      reply: true,
      caption:
        "The primary acknowledges the write. Recording a log sequence number (LSN) or equivalent replication position, here 42, gives a later read something to wait for.",
    },
    {
      from: "u",
      to: "r",
      label: "Read profile",
      caption: "You refresh the page, and the read goes to a replica.",
    },
    {
      from: "r",
      to: "u",
      label: "Ana, position 42 has not arrived",
      reply: true,
      caption: "The replica still shows “Ana.” That is replication lag.",
    },
    {
      from: "p",
      to: "r",
      label: "Replicate change at position 42",
      reply: true,
      caption: "The replica copies the change at position 42 from the primary.",
    },
    {
      from: "u",
      to: "r",
      label: "Read after replica applies position 42",
      caption:
        "This read waits for a replica to apply at least position 42. Waiting for the replication position can add read latency.",
    },
    {
      from: "r",
      to: "u",
      label: "Anya",
      reply: true,
      caption:
        "The replica returns “Anya.” The other option, routing a read that must see the user's own change to the primary, spends primary capacity instead.",
    },
  ],
};

export default spec;
