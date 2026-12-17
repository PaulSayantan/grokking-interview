/**
 * Replaces the PACELC decision tree (concepts.md "PACELC theorem"). One
 * question splits into the partition branch and the normal-operation branch;
 * each branch has its own two outcomes. "Branch" modes walk one side; "Corner"
 * modes light one outcome on each side, using the rows of the section's
 * "two independent branches" table. Edge labels are the source's own.
 * Phones: the partition subtree first, then a right gutter carries
 * "Normal operation" past it to the second question.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/02-pacelc-branches",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "PACELC names the two choices separately",
  source: { kind: "mermaid", hash: "7cca9c219529c45c", heading: "PACELC theorem" },
  w: 616,
  h: 280,
  nodes: [
    { id: "q", x: 146, y: 6, w: 284, h: 52, shape: "decision", lines: ["Can the required replicas communicate?"] },
    { id: "p", x: 36, y: 118, w: 192, h: 56, shape: "decision", lines: ["Which guarantee", "does the operation favor?"] },
    { id: "e", x: 337, y: 118, w: 214, h: 56, shape: "decision", lines: ["Does the operation wait", "for coordination?"] },
    { id: "pa", x: 4, y: 206, w: 112, h: 68, lines: ["PA, continue", "and allow", "divergence"] },
    { id: "pc", x: 142, y: 206, w: 122, h: 68, lines: ["PC, preserve", "consistency and", "possibly refuse"] },
    { id: "el", x: 290, y: 206, w: 134, h: 68, lines: ["EL, reply sooner", "and allow weaker", "reads or writes"] },
    { id: "ec", x: 450, y: 206, w: 162, h: 68, lines: ["EC, pay coordination", "or commit latency for", "a stronger guarantee"] },
  ],
  edges: [
    { from: "q", to: "p", label: "Partition", d: "M262 58 V88 H132 V116", lx: 197, ly: 82 },
    { from: "q", to: "e", label: "Normal operation", d: "M314 58 V88 H444 V116", lx: 379, ly: 82 },
    { from: "p", to: "pa", d: "M60 174 V204" },
    { from: "p", to: "pc", d: "M203 174 V204" },
    { from: "e", to: "el", d: "M357 174 V204" },
    { from: "e", to: "ec", d: "M531 174 V204" },
  ],
  narrow: {
    w: 340,
    h: 426,
    nodes: {
      q: { x: 28, y: 6, w: 284, h: 52 },
      p: { x: 70, y: 98, w: 192, h: 56 },
      pa: { x: 40, y: 176, w: 112, h: 68 },
      pc: { x: 174, y: 176, w: 122, h: 68 },
      e: { x: 49, y: 270, w: 214, h: 56 },
      el: { x: 4, y: 352, w: 134, h: 68 },
      ec: { x: 160, y: 352, w: 162, h: 68 },
    },
    edges: [
      { d: "M166 58 V96", lx: 173, ly: 82, lanchor: "start" },
      // Right gutter past the partition subtree; it turns into the question above EL and EC.
      { d: "M312 32 H332 V298 H265", lx: 328, ly: 165, lrot: true },
      { d: "M96 154 V174" },
      { d: "M235 154 V174" },
      { d: "M71 326 V350" },
      { d: "M241 326 V350" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Branch",
      label: "Both branches",
      on: ["q", "p", "e", "pa", "pc", "el", "ec"],
      caption:
        "If there is a Partition, choose between Availability and Consistency. Else, with normal communication, weigh Latency against Consistency.",
    },
    {
      id: "partition",
      group: "Branch",
      label: "Partition",
      on: ["q", "p", "pa", "pc"],
      caption:
        "When the required replicas cannot communicate, the operation either continues and allows divergence (PA) or preserves consistency and possibly refuses (PC).",
    },
    {
      id: "normal",
      group: "Branch",
      label: "Normal operation",
      on: ["q", "e", "el", "ec"],
      caption:
        "A Cassandra read at ONE needs one replica response; with three replicas, QUORUM needs two. A slow second reply can delay a quorum read even when every link works.",
    },
    {
      id: "pa-el",
      group: "Corner",
      label: "PA/EL",
      on: ["q", "p", "e", "pa", "el"],
      caption:
        "Original Dynamo or low-consistency Cassandra operations favor availability where the configured operation can proceed. In normal operation they favor nearby, lower latency responses.",
    },
    {
      id: "pc-ec",
      group: "Corner",
      label: "PC/EC",
      on: ["q", "p", "e", "pc", "ec"],
      caption:
        "Spanner, or synchronous PostgreSQL with a fenced primary and appropriate read routing, preserves the configured consistency guarantee and pays for replication or other coordination. Spanner's commit-wait is a normal-operation cost paid for external consistency.",
    },
    {
      id: "pc-el",
      group: "Corner",
      label: "PC/EL",
      on: ["q", "p", "e", "pc", "el"],
      caption:
        "Yahoo PNUTS, also called Sherpa, preserves the per-record update timeline and restricts writes that cannot reach its authority. It serves some reads from nearby, possibly older versions.",
    },
    {
      id: "pa-ec",
      group: "Corner",
      label: "PA/EC",
      on: ["q", "p", "e", "pa", "ec"],
      caption:
        "Abadi's 2012 classification put MongoDB in PA/EC: the historical design favored availability during failures. Current behavior depends on the operation and settings.",
    },
  ],
  text: [
    "Can the required replicas communicate?",
    "Partition → Which guarantee does the operation favor?",
    "Which guarantee does the operation favor? → PA, continue and allow divergence",
    "Which guarantee does the operation favor? → PC, preserve consistency and possibly refuse",
    "Normal operation → Does the operation wait for coordination?",
    "Does the operation wait for coordination? → EL, reply sooner and allow weaker reads or writes",
    "Does the operation wait for coordination? → EC, pay coordination or commit latency for a stronger guarantee",
  ],
};

export default spec;
