/**
 * Replaces the CAP decision flowchart (concepts.md "CAP applies when
 * communication is broken"). The two long edge labels sit above a channel
 * under the question, so each lies on a straight run. Modes name the section's
 * two operations: reserving the last mug (CP-style) and adding it to a cart
 * (AP-style). The CP / AP paragraph under the figure is not repeated.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/26-cap-partition",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A partition forces a choice per operation",
  source: { kind: "mermaid", hash: "789bca299b99c945", heading: "CAP applies when communication is broken" },
  w: 674,
  h: 268,
  nodes: [
    { id: "part", x: 236, y: 6, w: 210, h: 44, shape: "pill", tone: "warn", lines: ["Regions cannot communicate"] },
    { id: "choice", x: 216, y: 84, w: 250, h: 52, shape: "decision", lines: ["What does this operation require?"] },
    { id: "cp", x: 12, y: 196, w: 176, h: 68, lines: ["Reject or wait", "where authority cannot", "be established"] },
    { id: "ap", x: 494, y: 196, w: 176, h: 68, lines: ["Serve locally", "and reconcile possible", "disagreement later"] },
  ],
  edges: [
    { from: "part", to: "choice", d: "M341 50 V82" },
    { from: "choice", to: "cp", label: "Preserve one authoritative order", d: "M316 136 V164 H100 V194", lx: 202, ly: 158 },
    { from: "choice", to: "ap", label: "Accept independent local updates", d: "M366 136 V164 H582 V194", lx: 480, ly: 158 },
  ],
  // Phones: CP under the question on the left, AP further down on the right; each label beside its vertical run.
  narrow: {
    w: 340,
    h: 374,
    nodes: {
      part: { x: 65, y: 4, w: 210, h: 44 },
      choice: { x: 45, y: 76, w: 250, h: 52 },
      cp: { x: 26, y: 180, w: 176, h: 68 },
      ap: { x: 138, y: 300, w: 176, h: 68 },
    },
    edges: [
      { d: "M170 48 V74" },
      { d: "M70 128 V178", lx: 77, ly: 158, lanchor: "start" },
      // Leaves the decision's flat right side (its bottom corners are cut), then drops past CP.
      { d: "M295 102 H306 V298", lx: 299, ly: 278, lanchor: "end" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Operation",
      label: "Partition",
      on: ["part", "choice", "cp", "ap"],
      caption:
        "During a partition, a replicated system cannot guarantee both consistency and availability for all relevant operations. In CAP, consistency means linearizability, and availability means requests to non-failing nodes eventually receive the required response.",
    },
    {
      id: "cp",
      group: "Operation",
      label: "Reserve stock",
      on: ["part", "choice", "cp"],
      caption:
        "Region A and region B each last saw stock 1. If both independently sell that unit, the shop oversells, so a coordinated reservation must restrict the side that lacks authority.",
    },
    {
      id: "ap",
      group: "Operation",
      label: "Add to cart",
      on: ["part", "choice", "ap"],
      caption:
        "A mergeable cart can behave differently: Ana can add the mug locally and reconcile the cart later. Adding to a cart does not promise a stock reservation.",
    },
  ],
};

export default spec;
