/**
 * Replaces the max.poll.interval.ms loop (concepts.md "Three timeouts that
 * decide when a member is dead"). The cycle is drawn as a ring: the stall runs
 * along the top row, reassignment and rejoin along the bottom, and the
 * "same batch" edge returns to the poll. Walk modes split the stall from the
 * reassignment. Captions use the section's storm definition, the heartbeat
 * paragraph and the settings table; the 500-record arithmetic right after the
 * figure is left to the page (the controller's `rebalance` sim works it).
 * Long labels are a title plus their own detail; the text version keeps the
 * source wording. Phones: one column, the return edge loops under the last
 * node and up the left gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/16-poll-timeout-loop",
  topic: "message-queues-and-async",
  family: "flow",
  title: "A handler slower than max.poll.interval.ms can loop through rebalances",
  source: { kind: "mermaid", hash: "e259cf09e1dca5e4", heading: "Three timeouts that decide when a member is dead" },
  w: 684,
  h: 156,
  nodes: [
    { id: "p", x: 4, y: 12, w: 214, h: 44, lines: ["Consumer polls a large batch"] },
    { id: "h", x: 248, y: 6, w: 224, h: 56, tone: "warn", lines: ["Handler takes too long", "more than max.poll.interval.ms"] },
    { id: "e", x: 502, y: 6, w: 178, h: 56, tone: "bad", lines: ["Member stalls", "no valid group progress"] },
    { id: "r", x: 450, y: 108, w: 230, h: 44, lines: ["Group reassigns its partitions"] },
    { id: "j", x: 40, y: 108, w: 142, h: 44, lines: ["Consumer rejoins"] },
  ],
  edges: [
    { from: "p", to: "h", d: "M218 34 H246" },
    { from: "h", to: "e", d: "M472 34 H500" },
    { from: "e", to: "r", d: "M591 62 V106" },
    { from: "r", to: "j", d: "M450 130 H184" },
    {
      from: "j",
      to: "p",
      label: "Batch size and handler latency stay the same",
      d: "M111 108 V58",
      lx: 118,
      ly: 88,
      lanchor: "start",
    },
  ],
  narrow: {
    w: 340,
    h: 396,
    nodes: {
      p: { x: 26, y: 6, w: 214, h: 44 },
      h: { x: 26, y: 76, w: 224, h: 56 },
      e: { x: 26, y: 158, w: 178, h: 56 },
      r: { x: 26, y: 240, w: 230, h: 44 },
      j: { x: 26, y: 310, w: 142, h: 44 },
    },
    // The return edge leaves under "Consumer rejoins", so its label can run level beneath it.
    edges: [
      { d: "M97 50 V74" },
      { d: "M97 132 V156" },
      { d: "M97 214 V238" },
      { d: "M97 284 V308" },
      { d: "M50 354 V372 H12 V28 H24", lx: 12, ly: 390, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "Loop",
      on: ["p", "h", "e", "r", "j"],
      caption:
        "A rebalance storm is repeated reassignment that interrupts processing faster than the group can settle. Consumers can look healthy while committed offsets barely move and lag keeps rising.",
    },
    {
      id: "stall",
      group: "Walk",
      label: "Stall",
      on: ["p", "h", "e"],
      caption:
        "Background heartbeats, introduced by KIP-62, show that the client can still talk to Kafka while a long handler runs. The poll-interval guard, 5 minutes by default in the classic Java consumer, detects a handler that never gets back to the poll loop.",
    },
    {
      id: "reassign",
      group: "Walk",
      label: "Reassign",
      on: ["e", "r", "j", "p"],
      caption:
        "The group reassigns the member's partitions, and the consumer rejoins. With the same batch size and handler latency, the next large batch runs past the same limit.",
    },
  ],
  text: [
    "Consumer polls a large batch → Handler takes longer than max.poll.interval.ms",
    "Handler takes longer than max.poll.interval.ms → Member stops making valid group progress",
    "Member stops making valid group progress → Group reassigns its partitions",
    "Group reassigns its partitions → Consumer rejoins",
    "Consumer rejoins → Consumer polls a large batch (Batch size and handler latency stay the same)",
  ],
};

export default spec;
