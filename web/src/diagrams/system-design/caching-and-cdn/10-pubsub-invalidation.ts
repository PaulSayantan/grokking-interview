/**
 * Replaces the pub/sub invalidation fan-out (concepts.md "Pub/sub: notify
 * every local cache"). The source labels "Instance X deletes L1 copy" split
 * into a title and a detail line so three fit side by side. The two delivery
 * modes dim the instances an event does not reach, as that section's delivery
 * and Kafka consumer-group paragraphs describe.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/10-pubsub-invalidation",
  topic: "caching-and-cdn",
  family: "flow",
  title: "Pub/sub: every instance deletes its own L1 copy",
  source: { kind: "mermaid", hash: "e0feebafceeadc91", heading: "Pub/sub: notify every local cache" },
  w: 538,
  h: 228,
  nodes: [
    { id: "writer", x: 174, y: 6, w: 190, h: 44, shape: "pill", lines: ["Writer commits user:42"] },
    { id: "bus", x: 164, y: 76, w: 210, h: 48, lines: ["Publish invalidation event"] },
    { id: "a", x: 4, y: 166, w: 150, h: 56, lines: ["Instance A", "deletes L1 copy"] },
    { id: "b", x: 194, y: 166, w: 150, h: 56, lines: ["Instance B", "deletes L1 copy"] },
    { id: "c", x: 384, y: 166, w: 150, h: 56, lines: ["Instance C", "deletes L1 copy"] },
  ],
  edges: [
    { from: "writer", to: "bus" },
    { from: "bus", to: "a", fromSide: "l", toSide: "t" },
    { from: "bus", to: "b" },
    { from: "bus", to: "c", fromSide: "r", toSide: "t" },
  ],
  // Phones: the instances in one column; B is reached through the right gutter, C through the left.
  narrow: {
    w: 340,
    h: 376,
    nodes: {
      writer: { x: 75, y: 6, w: 190, h: 44 },
      bus: { x: 65, y: 76, w: 210, h: 48 },
      a: { x: 90, y: 150, w: 160, h: 56 },
      b: { x: 90, y: 232, w: 160, h: 56 },
      c: { x: 90, y: 314, w: 160, h: 56 },
    },
    edges: [null, null, { fromSide: "r", toSide: "r" }, { fromSide: "l", toSide: "l" }],
  },
  initial: "fanout",
  modes: [
    {
      id: "fanout",
      group: "Delivery",
      label: "Every instance",
      on: ["writer", "bus", "a", "b", "c"],
      caption:
        "Deleting the shared Redis entry does not delete copies held in 63 application heaps. Pub/sub sends the invalidation event to subscribers, and each application instance removes its local entry.",
    },
    {
      id: "dropped",
      group: "Delivery",
      label: "Event dropped",
      on: ["writer", "bus", "a", "b"],
      caption:
        "At-most-once delivery can drop an event; at-least-once delivery retries and may send duplicates, so deletes should be idempotent. Keep a short local TTL for missed events or disconnected instances.",
    },
    {
      id: "group",
      group: "Delivery",
      label: "One consumer group",
      on: ["writer", "bus", "a"],
      caption:
        "A single Kafka consumer group distributes messages among its members; it does not automatically deliver every invalidation to every instance. Use a fan-out design appropriate to the L1 copies you maintain.",
    },
  ],
};

export default spec;
