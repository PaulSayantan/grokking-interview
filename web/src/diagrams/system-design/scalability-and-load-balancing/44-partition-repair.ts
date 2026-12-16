/**
 * Replaces the partition-repair flowchart (concepts.md "Repairing concurrent
 * writes after a partition"). Phase modes show the split and the repair; rule
 * modes swap in the section's three conflict rules on the repair path.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/44-partition-repair",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Concurrent writes are repaired after the partition",
  source: { kind: "mermaid", hash: "d1d5dae35f82d0c7", heading: "Repairing concurrent writes after a partition" },
  w: 690,
  h: 152,
  nodes: [
    { id: "a", x: 4, y: 8, w: 120, h: 52, lines: ["Region A", "accepts Ana"] },
    { id: "b", x: 4, y: 92, w: 120, h: 52, lines: ["Region B", "accepts Anya"] },
    { id: "m", x: 158, y: 42, w: 148, h: 68, lines: ["Link recovers", "replicas exchange", "versions"] },
    { id: "r", x: 340, y: 48, w: 148, h: 56, lines: ["Apply the chosen", "conflict rule"] },
    { id: "c", x: 522, y: 48, w: 164, h: 56, tone: "ok", lines: ["Replicas converge", "on the resolved value"] },
  ],
  edges: [
    { from: "a", to: "m" },
    { from: "b", to: "m" },
    { from: "m", to: "r" },
    { from: "r", to: "c" },
  ],
  // Phones: the two regions side by side, then the repair steps in one column.
  narrow: {
    w: 340,
    h: 318,
    nodes: {
      a: { x: 26, y: 4, w: 132, h: 52 },
      b: { x: 182, y: 4, w: 132, h: 52 },
      m: { x: 26, y: 92, w: 288, h: 68 },
      r: { x: 26, y: 184, w: 288, h: 52 },
      c: { x: 26, y: 260, w: 288, h: 52 },
    },
    edges: [{ tf: 0.2292 }, { tf: 0.7708 }, null, null],
  },
  initial: "repair",
  modes: [
    {
      id: "split",
      group: "Phase",
      label: "During the partition",
      on: ["a", "b"],
      caption:
        "A network partition prevents the regions from communicating. At 10:00 UTC, region A accepts the profile name “Ana” and region B accepts “Anya” for the same profile.",
    },
    {
      id: "repair",
      group: "Phase",
      label: "Link returns",
      on: ["a", "b", "m", "r", "c"],
      caption:
        "When the link returns, the replicas exchange versions and the system must decide what the profile should show. Applying the chosen conflict rule lets them converge.",
    },
    {
      id: "lww",
      group: "Rule",
      label: "Last-write-wins",
      on: ["m", "r", "c"],
      caption:
        "Last-write-wins chooses the version with the highest timestamp or logical version. A clock error can change the winner, and even with accurate clocks one concurrent update can disappear.",
    },
    {
      id: "crdt",
      group: "Rule",
      label: "CRDT",
      on: ["m", "r", "c"],
      caption:
        "A conflict-free replicated data type defines how replicas combine updates and converge. A set that only allows additions can preserve two independent additions by taking their union.",
    },
    {
      id: "merge",
      group: "Rule",
      label: "Application merge",
      on: ["m", "r", "c"],
      caption:
        "An application merge uses domain rules. A cart can keep two independent item additions, but two different names for a single field may need a winner or human review.",
    },
  ],
};

export default spec;
