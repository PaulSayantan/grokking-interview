/**
 * Replaces the fan-out flowchart (concepts.md "Fan-out patterns"). One event,
 * one topic or exchange, three destinations in a row, and the email failure
 * path under its own queue. The hub's label is restructured as a title plus
 * a detail ("Topic or exchange" / "SNS, Kafka, or RabbitMQ") so it fits a
 * phone; it keeps the source's three options. Captions use the section's
 * opening and its application-side fan-out paragraph; the SNS / Kafka read-
 * cost paragraph right after the figure is left to the page.
 * Phones: a bus from the hub down the left; email sits last so its failure
 * path can drop straight down.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/11-fanout-destinations",
  topic: "message-queues-and-async",
  family: "flow",
  title: "One event, three independent destinations",
  source: { kind: "mermaid", hash: "d359de20351fbfec", heading: "Fan-out patterns" },
  w: 584,
  h: 306,
  nodes: [
    { id: "a", x: 215, y: 6, w: 140, h: 44, shape: "pill", lines: ["One order event"] },
    { id: "b", x: 195, y: 76, w: 180, h: 56, lines: ["Topic or exchange", "SNS, Kafka, or RabbitMQ"] },
    { id: "s", x: 4, y: 162, w: 176, h: 44, lines: ["Search queue or group"] },
    { id: "e", x: 204, y: 162, w: 162, h: 44, lines: ["Email queue or group"] },
    { id: "n", x: 390, y: 162, w: 190, h: 44, lines: ["Analytics queue or group"] },
    { id: "r", x: 204, y: 256, w: 162, h: 44, tone: "warn", lines: ["Email retries or DLQ"] },
  ],
  edges: [
    { from: "a", to: "b", d: "M285 50 V74" },
    { from: "b", to: "s", d: "M195 104 H92 V160" },
    { from: "b", to: "e", d: "M285 132 V160" },
    { from: "b", to: "n", d: "M375 104 H485 V160" },
    {
      from: "e",
      to: "r",
      label: "Email failure stays on its own path",
      dashed: true,
      d: "M285 206 V254",
      lx: 292,
      ly: 236,
      lanchor: "start",
    },
  ],
  narrow: {
    w: 340,
    h: 434,
    nodes: {
      a: { x: 46, y: 6, w: 140, h: 44 },
      b: { x: 26, y: 72, w: 180, h: 56 },
      s: { x: 80, y: 154, w: 176, h: 44 },
      n: { x: 80, y: 222, w: 190, h: 44 },
      e: { x: 80, y: 290, w: 162, h: 44 },
      r: { x: 80, y: 384, w: 162, h: 44 },
    },
    edges: [
      { d: "M116 50 V70" },
      { d: "M50 128 V176 H78" },
      { d: "M50 128 V312 H78" },
      { d: "M50 128 V244 H78" },
      { d: "M100 334 V382", lx: 107, ly: 363, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Show",
      label: "Every destination",
      on: ["a", "b", "s", "e", "n"],
      caption:
        "An order produces one OrderPlaced event, and search, email, and analytics each have a job to do. Fan-out gives one event several independent destinations.",
    },
    {
      id: "email",
      group: "Show",
      label: "Email fails",
      on: ["a", "b", "s", "e", "n", "r"],
      caption:
        "The email failure stays on its own path, in email retries or a DLQ. Independent subscriptions let each destination track that outcome without a shared worker coordinating every call.",
    },
  ],
};

export default spec;
