/**
 * Replaces the transactional-outbox sequence (concepts.md "Patterns that set a
 * consistency boundary"). Captions use the section's opening paragraph and the
 * Transactional outbox row of its pattern table; the rollback / crash-replay
 * paragraph right after the figure is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "cap-theorem-and-consistency/14-transactional-outbox",
  topic: "cap-theorem-and-consistency",
  family: "sequence",
  title: "Transactional outbox: commit the event with the order, publish later",
  source: { kind: "mermaid", hash: "0df950262e613619", heading: "Patterns that set a consistency boundary" },
  participants: [
    { id: "s", label: "Order service" },
    { id: "d", label: "Database" },
    { id: "r", label: "Outbox relay" },
    { id: "b", label: "Message bus" },
  ],
  intro:
    "An order database can commit a purchase before search, analytics, and a feed know about it. With a transactional outbox, the state change and the message record commit in the same database transaction, and a relay publishes later.",
  steps: [
    {
      from: "s",
      to: "d",
      label: "Save order and outbox event in one transaction",
      caption: "The order service writes the state change and the message record in the same database transaction.",
    },
    {
      from: "d",
      to: "s",
      label: "Both changes commit",
      reply: true,
      caption:
        "Both changes commit together. The architecture still has to decide which parts may lag and how they catch up.",
    },
    {
      from: "r",
      to: "d",
      label: "Read unpublished event",
      caption: "A relay publishes later: it reads the unpublished event from the database.",
    },
    {
      from: "d",
      to: "r",
      label: "OrderPlaced, outbox ID 812",
      reply: true,
      caption: "The database returns the OrderPlaced event with outbox ID 812.",
    },
    { from: "r", to: "b", label: "Publish event 812", caption: "The relay publishes event 812 to the message bus." },
    {
      kind: "note",
      over: ["r", "b"],
      text: "A crash before the sent marker can cause a repeat",
      tone: "warn",
      caption: "Relay delay and retries can produce duplicate messages, so consumers must make repeated delivery safe.",
    },
    {
      from: "r",
      to: "d",
      label: "Mark event as sent",
      caption: "Only after publishing does the relay mark the event as sent.",
    },
  ],
};

export default spec;
