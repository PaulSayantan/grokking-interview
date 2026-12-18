/**
 * Replaces the transactional-outbox sequence (concepts.md "The outbox pattern
 * and change data capture"). The two frames name the halves the prose
 * separates: one database transaction, then a separate delivery path; they are
 * not alternatives. Captions use the dual-write and outbox paragraphs, the
 * pseudo-transaction, the polling-publisher, XA and inbox paragraphs. The
 * paragraph right after the figure (publish again after a crash, wait for
 * confirmation, stable event ID) is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "message-queues-and-async/13-outbox-relay",
  topic: "message-queues-and-async",
  family: "sequence",
  title: "The outbox commits the order and its event row together",
  source: { kind: "mermaid", hash: "39b679a5def93538", heading: "The outbox pattern and change data capture" },
  participants: [
    { id: "s", label: "Order service" },
    { id: "d", label: "Order database" },
    { id: "r", label: "Relay" },
    { id: "k", label: "Broker" },
  ],
  intro:
    "If the database commits and the process crashes before the publish, downstream services never hear about the order: two independent writes create the dual-write problem. A transactional outbox puts the business update and an event row in one database transaction.",
  frames: [
    { label: "One database transaction", from: 0, to: 1 },
    { label: "Separate delivery path", from: 2, to: 6 },
  ],
  steps: [
    {
      from: "s",
      to: "d",
      label: "Commit order 812 and its outbox row",
      caption:
        "The service inserts order 812 into orders and event 812 with its payload into outbox, then commits. Both rows commit or both roll back.",
    },
    {
      from: "d",
      to: "s",
      label: "Both rows committed",
      reply: true,
      caption:
        "The event row is a durable instruction to publish. A separate relay does the publishing, so accepting the order can survive a temporary broker outage.",
    },
    {
      from: "r",
      to: "d",
      label: "Read unpublished row 812",
      caption:
        "A polling publisher can query SELECT ... WHERE published=false using an index and a bounded batch. With a two-second interval, an event may wait nearly two seconds to be found.",
    },
    {
      from: "r",
      to: "k",
      label: "Publish OrderPlaced 812",
      caption:
        "The relay publishes OrderPlaced 812. Keep per-aggregate IDs and sequence rules when a relay could publish updates for the same entity in a different order.",
    },
    {
      from: "k",
      to: "r",
      label: "Acknowledge durable publish",
      reply: true,
      caption:
        "The broker acknowledges a durable publish. Kafka's transaction API does not provide a general XA transaction with a database; the outbox is a local alternative with a separate delivery path.",
    },
    {
      kind: "note",
      over: ["r", "d"],
      text: "Crash before marking sent can cause another publish",
      tone: "warn",
      caption:
        "A crash before the row is marked sent can cause another publish. On the receiving side, the inbox pattern records processed message IDs, in the same transaction as the local effect.",
    },
    {
      from: "r",
      to: "d",
      label: "Mark row sent or remove it",
      caption:
        "The relay marks row 812 sent or removes it. The outbox costs an outbox table, publishing infrastructure, and duplicate handling.",
    },
  ],
};

export default spec;
