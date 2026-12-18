/**
 * Replaces the checkout handoff flowchart (concepts.md "Why asynchronous
 * messaging, and when it hurts"). The chain runs down the middle; after the
 * durable handoff it forks into the customer's confirmation (left) and the
 * broker's email work (right). Modes take each path; captions use the
 * section's opening paragraph and the message-broker paragraph. The
 * load-leveling paragraph right after the figure is left to the page.
 * Phones: the chain runs down the left; the confirmation steps right, and the
 * email path continues down the left rail past it.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/01-durable-handoff",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Checkout confirms the saved order; an email worker catches up later",
  source: { kind: "mermaid", hash: "990175c4149c5101", heading: "Why asynchronous messaging, and when it hurts" },
  w: 528,
  h: 368,
  nodes: [
    { id: "u", x: 152, y: 6, w: 196, h: 44, shape: "pill", lines: ["Customer places an order"] },
    { id: "c", x: 151, y: 80, w: 198, h: 44, lines: ["Checkout saves the order"] },
    { id: "h", x: 152, y: 154, w: 196, h: 44, lines: ["Record a durable handoff"] },
    { id: "a", x: 4, y: 240, w: 188, h: 44, tone: "ok", lines: ["Confirm the saved order"] },
    { id: "q", x: 300, y: 236, w: 200, h: 52, shape: "store", lines: ["Broker buffers email work"] },
    { id: "w", x: 277, y: 318, w: 246, h: 44, lines: ["Email worker sends when available"] },
  ],
  edges: [
    { from: "u", to: "c", d: "M250 50 V78" },
    { from: "c", to: "h", d: "M250 124 V152" },
    { from: "h", to: "a", d: "M152 176 H98 V238" },
    { from: "h", to: "q", d: "M348 176 H400 V234" },
    { from: "q", to: "w", d: "M400 288 V316" },
  ],
  narrow: {
    w: 340,
    h: 414,
    nodes: {
      u: { x: 26, y: 6, w: 196, h: 44 },
      c: { x: 26, y: 76, w: 198, h: 44 },
      h: { x: 26, y: 146, w: 196, h: 44 },
      a: { x: 126, y: 216, w: 188, h: 44 },
      q: { x: 26, y: 286, w: 200, h: 52 },
      w: { x: 26, y: 364, w: 246, h: 44 },
    },
    edges: [
      { d: "M124 50 V74" },
      { d: "M124 120 V144" },
      { d: "M170 190 V214" },
      { d: "M60 190 V284" },
      { d: "M110 338 V362" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Both paths",
      on: ["u", "c", "h", "a", "q", "w"],
      caption:
        "A customer places an order while the email service is restarting. If email is deferred, checkout can confirm the saved order while an email worker catches up later.",
    },
    {
      id: "reply",
      group: "Path",
      label: "Customer's path",
      on: ["u", "c", "h", "a"],
      caption:
        "If checkout called email by synchronous HTTP or gRPC, it would wait for a reply or a timeout. Here checkout saves the order, records a durable handoff and confirms the saved order.",
    },
    {
      id: "email",
      group: "Path",
      label: "Email work",
      on: ["h", "q", "w"],
      caption:
        "A message broker accepts messages from producers and makes them available to consumers. With a durable handoff, a worker can disappear and leave unacknowledged work available for another worker.",
    },
  ],
};

export default spec;
