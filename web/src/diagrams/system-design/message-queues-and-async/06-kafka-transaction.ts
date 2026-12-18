/**
 * Replaces the Kafka transaction sequence (concepts.md "Kafka's route: the
 * idempotent producer, transactions and read_committed"). The source's dotted
 * arrows (Kafka to the processor and to the reader) stay replies. The intro
 * quotes the crash case from the paragraph before the figure; step captions
 * use that paragraph, the section opening ("A Kafka transaction can cover
 * Kafka results and offsets"), the resume-position line from "Queue vs pub-sub
 * vs log-based streaming" and the read_committed paragraph. The API paragraph
 * right after the figure (transactional.id, sendOffsetsToTransaction, abort)
 * is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "message-queues-and-async/06-kafka-transaction",
  topic: "message-queues-and-async",
  family: "sequence",
  title: "Kafka commits the invoice and the input offset together",
  source: {
    kind: "mermaid",
    hash: "f6f696b124176be3",
    heading: "Kafka's route: the idempotent producer, transactions and read_committed",
  },
  participants: [
    { id: "p", label: "Stream processor" },
    { id: "k", label: "Kafka" },
    { id: "d", label: "Downstream reader" },
  ],
  intro:
    "Consider a processor that reads order offset 90, publishes an invoice, and then commits its input position. If it crashes after publishing but before committing offset 91, it can reread offset 90 and produce a new invoice record.",
  steps: [
    {
      from: "k",
      to: "p",
      label: "Read order at offset 90",
      reply: true,
      caption: "The stream processor reads the order at offset 90 from Kafka.",
    },
    {
      from: "p",
      to: "k",
      label: "Begin transaction and produce invoice",
      caption:
        "It begins a transaction and produces the invoice. The idempotent producer alone is not enough: publishing the same business event twice as two new sends can still create two records.",
    },
    {
      from: "p",
      to: "k",
      label: "Add input offset 91 to the transaction",
      caption: "It adds input offset 91, the next position to resume from, to the same transaction.",
    },
    {
      kind: "note",
      over: ["p", "k"],
      text: "Commit makes output and offset durable together",
      caption:
        "Commit makes the output and the offset durable together. Producer retry deduplication alone does not cover a crash between publishing and committing the offset.",
    },
    {
      from: "p",
      to: "k",
      label: "Commit transaction",
      caption: "The processor commits the transaction. A Kafka transaction can cover Kafka results and offsets.",
    },
    {
      from: "k",
      to: "d",
      label: "Read committed invoice",
      reply: true,
      caption:
        "The downstream reader sees the committed invoice. Consumers that must see only committed output set isolation.level=read_committed and skip aborted transactional records.",
    },
  ],
};

export default spec;
