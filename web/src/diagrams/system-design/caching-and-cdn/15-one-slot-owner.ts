/**
 * Replaces the "one key, one hash slot" flowchart (concepts.md "Why sharding
 * does not split one key"). The cluster's nodes share the right-hand column;
 * the hot key's lane runs through its slot above the other keys' fan-out.
 * Captions come from that subsection (16,384 slots, one primary owner, Node D,
 * 4,000 reads per second short) and the section's hot-shard sentence.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/15-one-slot-owner",
  topic: "caching-and-cdn",
  family: "flow",
  title: "One hot key lands on one owner",
  source: { kind: "mermaid", hash: "67e4db980c626fee", heading: "Why sharding does not split one key" },
  w: 558,
  h: 212,
  nodes: [
    { id: "hot", x: 4, y: 8, w: 130, h: 56, shape: "pill", tone: "warn", lines: ["One key", "24,000 reads/s"] },
    { id: "slot", x: 174, y: 8, w: 160, h: 56, lines: ["One hash slot", "CRC16(key) mod 16384"] },
    { id: "a", x: 374, y: 8, w: 180, h: 56, tone: "bad", lines: ["Node A", "capacity 20,000 reads/s"] },
    { id: "other", x: 14, y: 129, w: 110, h: 44, shape: "pill", lines: ["Other keys"] },
    { id: "b", x: 374, y: 96, w: 90, h: 44, lines: ["Node B"] },
    { id: "c", x: 374, y: 162, w: 90, h: 44, lines: ["Node C"] },
  ],
  edges: [
    { from: "hot", to: "slot" },
    { from: "slot", to: "a" },
    // Separate ports on Other's right side keep the two elbows from sharing a segment.
    { from: "other", to: "b", ff: 0.3 },
    { from: "other", to: "c", ff: 0.7 },
  ],
  // Phones: the hot key's chain down the middle, then the other keys over Nodes B and C.
  narrow: {
    w: 340,
    h: 398,
    nodes: {
      hot: { x: 95, y: 6, w: 150, h: 56 },
      slot: { x: 85, y: 88, w: 170, h: 56 },
      a: { x: 75, y: 170, w: 190, h: 56 },
      other: { x: 115, y: 270, w: 110, h: 44 },
      b: { x: 60, y: 348, w: 90, h: 44 },
      c: { x: 190, y: 348, w: 90, h: 44 },
    },
    edges: [null, null, { d: "M148 314 V330 H105 V346" }, { d: "M192 314 V330 H235 V346" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Whole cluster",
      on: ["hot", "slot", "a", "other", "b", "c"],
      caption: "Sharding distributes keys among owners. It does not normally divide requests for one key among multiple owners.",
    },
    {
      id: "hot",
      group: "Follow",
      label: "The hot key",
      on: ["hot", "slot", "a"],
      caption:
        "One key belongs to one of 16,384 hash slots, which has one primary owner in the normal stable state. Adding Node D does not help this key unless routing or replication changes: Node A is still 4,000 reads per second short.",
    },
    {
      id: "others",
      group: "Follow",
      label: "Other keys",
      on: ["other", "b", "c"],
      caption: "Other keys spread across the remaining nodes. The overloaded node is a hot shard, while other nodes may sit mostly idle.",
    },
  ],
};

export default spec;
