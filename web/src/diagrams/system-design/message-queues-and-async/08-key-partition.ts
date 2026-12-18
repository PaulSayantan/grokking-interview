/**
 * Replaces the key-to-partition flowchart (concepts.md "Ordering and
 * partitioning"). Two independent chains, one per key; one mode per key.
 * Captions use the section's user 42 / user 99 opening and its "A Kafka
 * partition stores records in offset order" paragraph. The remapping
 * paragraph right after the figure is left to the page (the controller's
 * `remap` sim shows it). Phones: the user 42 chain first, then the user 99
 * chain stepped right, so the two read as separate streams.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/08-key-partition",
  topic: "message-queues-and-async",
  family: "flow",
  title: "The same key lands in one partition, in offset order",
  source: { kind: "mermaid", hash: "fb81b5771837e630", heading: "Ordering and partitioning" },
  w: 426,
  h: 286,
  nodes: [
    { id: "u", x: 10, y: 6, w: 180, h: 44, shape: "pill", lines: ["User 42 profile events"] },
    { id: "v", x: 240, y: 6, w: 180, h: 44, shape: "pill", lines: ["User 99 profile events"] },
    { id: "p", x: 40, y: 92, w: 120, h: 48, shape: "store", lines: ["Partition 1"] },
    { id: "q", x: 270, y: 92, w: 120, h: 48, shape: "store", lines: ["Partition 3"] },
    { id: "a", x: 12, y: 166, w: 176, h: 44, lines: ["Offset 12 applies edit"] },
    { id: "b", x: 5, y: 236, w: 190, h: 44, lines: ["Offset 13 applies delete"] },
    { id: "c", x: 247, y: 166, w: 166, h: 44, lines: ["Independent offsets"] },
  ],
  edges: [
    { from: "u", to: "p", label: "Same key", d: "M100 50 V90", lx: 107, ly: 75, lanchor: "start" },
    { from: "v", to: "q", label: "Different key", d: "M330 50 V90", lx: 337, ly: 75, lanchor: "start" },
    { from: "p", to: "a", d: "M100 140 V164" },
    { from: "a", to: "b", d: "M100 210 V234" },
    { from: "q", to: "c", d: "M330 140 V164" },
  ],
  narrow: {
    w: 340,
    h: 526,
    nodes: {
      u: { x: 31, y: 6, w: 180, h: 44 },
      p: { x: 61, y: 92, w: 120, h: 48 },
      a: { x: 33, y: 166, w: 176, h: 44 },
      b: { x: 26, y: 236, w: 190, h: 44 },
      v: { x: 134, y: 316, w: 180, h: 44 },
      q: { x: 164, y: 402, w: 120, h: 48 },
      c: { x: 141, y: 476, w: 166, h: 44 },
    },
    edges: [
      { d: "M121 50 V90", lx: 128, ly: 75, lanchor: "start" },
      { d: "M224 360 V400", lx: 231, ly: 385, lanchor: "start" },
      { d: "M121 140 V164" },
      { d: "M121 210 V234" },
      { d: "M224 450 V474" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Key",
      label: "Both keys",
      on: ["u", "v", "p", "q", "a", "b", "c"],
      caption:
        "User 42 changes their profile and then deletes the account, while user 99 updates an unrelated profile at the same time. The design needs order for user 42's two events, with freedom to distribute unrelated events.",
    },
    {
      id: "k42",
      group: "Key",
      label: "User 42",
      on: ["u", "p", "a", "b"],
      caption:
        "Under a stable mapping, events for one key reach the same partition, which stores records in offset order. Offset 12 applies the edit and offset 13 applies the delete, in that order.",
    },
    {
      id: "k99",
      group: "Key",
      label: "User 99",
      on: ["v", "q", "c"],
      caption:
        "A different key can map to another partition. Events in different partitions have independent offsets, which leaves the system free to distribute unrelated events.",
    },
  ],
};

export default spec;
