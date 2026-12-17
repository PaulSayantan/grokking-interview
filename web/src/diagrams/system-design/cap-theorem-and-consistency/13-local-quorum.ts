/**
 * Replaces the LOCAL_QUORUM flowchart (concepts.md "What it costs: every
 * query is a correctness choice"): three replicas in us-east and three in
 * eu-west; a LOCAL_QUORUM write in us-east and a LOCAL_QUORUM read in eu-west
 * can count completely different replicas. The eu-west replicas sit under the
 * write column so the dashed "in flight" edge and B → C stay straight. The
 * globe traces the same legs; every placement is illustrative. Phones: one
 * column, with B → C running down a right gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/13-local-quorum",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "Two local quorums can miss each other",
  source: { kind: "mermaid", hash: "c0f2d4dbad1c8434", heading: "What it costs: every query is a correctness choice" },
  w: 640,
  h: 346,
  nodes: [
    { id: "w", x: 4, y: 4, w: 270, h: 44, lines: ["Write at LOCAL_QUORUM in us-east"] },
    { id: "a", x: 4, y: 82, w: 270, h: 56, lines: ["Two of three replicas acknowledge", "in us-east"] },
    { id: "b", x: 4, y: 220, w: 270, h: 44, lines: ["Replicas in eu-west"] },
    { id: "r", x: 366, y: 4, w: 270, h: 44, lines: ["Read at LOCAL_QUORUM in eu-west"] },
    { id: "c", x: 366, y: 220, w: 270, h: 44, lines: ["Two of three eu-west replicas reply"] },
    { id: "old", x: 366, y: 298, w: 270, h: 44, tone: "warn", lines: ["Read can return an older value"] },
  ],
  edges: [
    { from: "w", to: "a", d: "M139 48 V80" },
    { from: "a", to: "b", label: "Replication may still be in flight", dashed: true, d: "M139 138 V218", lx: 147, ly: 182, lanchor: "start" },
    { from: "r", to: "c", d: "M501 48 V212" },
    { from: "b", to: "c", d: "M274 242 H364" },
    { from: "c", to: "old", d: "M501 264 V296" },
  ],
  narrow: {
    w: 340,
    h: 492,
    nodes: {
      w: { x: 10, y: 4, w: 270, h: 44 },
      a: { x: 10, y: 76, w: 270, h: 56 },
      b: { x: 10, y: 212, w: 190, h: 44 },
      r: { x: 10, y: 290, w: 270, h: 44 },
      c: { x: 10, y: 372, w: 270, h: 44 },
      old: { x: 10, y: 444, w: 270, h: 44 },
    },
    edges: [
      { d: "M145 48 V74" },
      { d: "M50 132 V210", lx: 58, ly: 175, lanchor: "start" },
      { d: "M145 334 V370" },
      { d: "M200 234 H310 V394 H282" },
      { d: "M145 416 V442" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Request",
      label: "Both requests",
      on: ["w", "a", "b", "r", "c", "old"],
      caption:
        "Each LOCAL_QUORUM request waits only for a majority in its own data center, so the write and the later read can count completely different replicas.",
    },
    {
      id: "write",
      group: "Request",
      label: "Write in us-east",
      on: ["w", "a", "b"],
      caption: "A LOCAL_QUORUM write in us-east can return after two acknowledgments there, while replication to eu-west may still be in flight.",
    },
    {
      id: "read",
      group: "Request",
      label: "Read in eu-west",
      on: ["b", "r", "c", "old"],
      caption:
        "A subsequent LOCAL_QUORUM read in eu-west can return from two completely different replicas. If replication between regions is still in flight, the read can show the old value.",
    },
  ],
  view3d: {
    family: "globe",
    sites: {
      w: { lat: 38.9, lon: -77.4, label: "Write coordinator, us-east", eyebrow: "Write", illustrative: true, anchor: [-0.06, -0.3] },
      a: { lat: 41.5, lon: -81.7, label: "us-east replicas", eyebrow: "2 of 3 ack", illustrative: true, anchor: [1.06, 1.15] },
      b: { lat: 53.3, lon: -6.3, label: "eu-west replicas", eyebrow: "2 of 3 reply", illustrative: true, anchor: [1.06, 1.15] },
      r: { lat: 51.5, lon: -0.1, label: "Reader, eu-west", eyebrow: "Read", illustrative: true, anchor: [-0.06, -0.3] },
    },
    legs: {
      all: [
        ["w", "a"],
        ["a", "b"],
        ["r", "b"],
      ],
      write: [
        ["w", "a"],
        ["a", "b"],
      ],
      read: [["r", "b"]],
    },
    failing: {
      read: [["a", "b"]],
    },
  },
  text: [
    "Write at LOCAL_QUORUM in us-east → Two of three replicas acknowledge in us-east",
    "Two of three replicas acknowledge in us-east → Replicas in eu-west (Replication may still be in flight)",
    "Read at LOCAL_QUORUM in eu-west → Two of three eu-west replicas reply",
    "Replicas in eu-west → Two of three eu-west replicas reply",
    "Two of three eu-west replicas reply → Read can return an older value",
    "Globe: the write's legs stay in us-east while the read's stay in eu-west; in the read view the cross-region replication has not arrived. All placements are illustrative.",
  ],
};

export default spec;
