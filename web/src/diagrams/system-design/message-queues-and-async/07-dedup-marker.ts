/**
 * Replaces the dedup-marker sequence (concepts.md "Your own route: commit the
 * effect and the dedup marker together"). The source has no alt block; the
 * three frames only group its three deliveries (copy 1, copy 1 again, copy 2)
 * and use the diagram's own labels. Captions use the section's two paragraphs
 * before the figure, the duplicate-publish opening of "How exactly-once is
 * really achieved" and the at-least-once lines of "Delivery semantics". The
 * ON CONFLICT paragraph right after the figure is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "message-queues-and-async/07-dedup-marker",
  topic: "message-queues-and-async",
  family: "sequence",
  title: "Three deliveries of payment 812, one $40 debit",
  source: { kind: "mermaid", hash: "d333148385e2b5a2", heading: "Your own route: commit the effect and the dedup marker together" },
  participants: [
    { id: "r", label: "Outbox relay" },
    { id: "b", label: "Broker" },
    { id: "c", label: "Payment consumer" },
    { id: "d", label: "Ledger database", detail: "PostgreSQL" },
  ],
  intro:
    "Suppose the payment effect is a $40 debit recorded in the consumer's own PostgreSQL ledger. Both deliveries carry the same stable idempotency key, 812, for this operation.",
  frames: [
    { label: "First delivery of copy 1", from: 2, to: 4 },
    { label: "Redelivery of copy 1", from: 5, to: 8 },
    { label: "Delivery of copy 2", from: 9, to: 12 },
  ],
  steps: [
    {
      from: "r",
      to: "b",
      label: "Publish copy 1 of payment 812 for $40",
      caption: "The outbox relay publishes copy 1 of payment 812. Each copy requests a $40 payment.",
    },
    {
      from: "r",
      to: "b",
      label: "Publish copy 2 after relay restart",
      caption: "After a restart, the relay publishes the same event again. If a consumer applies both copies as new work, the total is $80.",
    },
    {
      from: "b",
      to: "c",
      label: "Deliver copy 1",
      caption: "The broker delivers copy 1. Its key, 812, can come from the business operation or a UUID generated once at the source.",
    },
    {
      from: "c",
      to: "d",
      label: "Commit unique marker 812 and $40 ledger debit",
      caption:
        "The consumer inserts the key under a unique constraint and writes the debit in the same transaction. The unique marker table is the dedup store.",
    },
    {
      kind: "note",
      over: ["c", "d"],
      text: "Worker crashes before acknowledgment",
      tone: "bad",
      caption:
        "The worker commits the result and crashes before its acknowledgment reaches the broker. The marker and the debit are already committed together.",
    },
    {
      from: "b",
      to: "c",
      label: "Redeliver copy 1",
      caption: "An unacknowledged record remains eligible for another delivery, so the broker redelivers copy 1.",
    },
    {
      from: "c",
      to: "d",
      label: "Try to insert marker 812",
      caption: "The consumer tries to insert marker 812 under its unique constraint.",
    },
    {
      from: "d",
      to: "c",
      label: "Marker already exists",
      reply: true,
      caption: "The consumer finds the marker, so it does not apply the debit again.",
    },
    {
      from: "c",
      to: "b",
      label: "Acknowledge copy 1 without another debit",
      caption: "It acknowledges copy 1 without another debit. The ledger still holds one $40 debit.",
    },
    {
      from: "b",
      to: "c",
      label: "Deliver copy 2",
      caption: "Copy 2, published after the relay restart, carries the same idempotency key, 812.",
    },
    {
      from: "c",
      to: "d",
      label: "Try to insert the same marker",
      caption:
        "Copy 2 tries to insert the same marker. The database handles two workers racing to insert one key, and only the worker that wins applies the debit.",
    },
    {
      from: "d",
      to: "c",
      label: "Marker still exists",
      reply: true,
      caption: "The marker still exists, so copy 2 applies no debit.",
    },
    {
      from: "c",
      to: "b",
      label: "Acknowledge copy 2 without another debit",
      caption: "Copy 2 is acknowledged without another debit. Two copies and three deliveries leave one $40 debit, not the $80 of applying both copies.",
    },
  ],
};

export default spec;
