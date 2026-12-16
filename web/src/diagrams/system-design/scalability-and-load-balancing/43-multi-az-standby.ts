/**
 * Replaces the multi-AZ flowchart (concepts.md "Multi-AZ and multi-region
 * architecture"). Modes: normal routing, AZ C failing, and the synchronous
 * write path. The 1 to 2 ms figure keeps the section's "on some paths".
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/43-multi-az-standby",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Three AZs behind one balancer, with a synchronous standby",
  source: { kind: "mermaid", hash: "a8dcbfa574de318f", heading: "Multi-AZ and multi-region architecture" },
  w: 690,
  h: 346,
  nodes: [
    { id: "l", x: 235, y: 6, w: 220, h: 48, lines: ["Regional load balancer"] },
    { id: "a", x: 30, y: 100, w: 180, h: 48, lines: ["App fleet", "in AZ A"] },
    { id: "b", x: 255, y: 100, w: 180, h: 48, lines: ["App fleet", "in AZ B"] },
    { id: "c", x: 480, y: 100, w: 180, h: 48, lines: ["App fleet", "in AZ C"] },
    { id: "p", x: 80, y: 192, w: 230, h: 52, shape: "store", lines: ["Primary database", "in AZ A"] },
    { id: "s", x: 80, y: 288, w: 230, h: 52, shape: "store", lines: ["Standby database", "in AZ B"] },
  ],
  edges: [
    { from: "l", to: "a", fromSide: "l", toSide: "t" },
    { from: "l", to: "b" },
    {
      from: "l",
      to: "c",
      label: "Stops routing after failure",
      dashed: true,
      fromSide: "r",
      toSide: "t",
      lx: 562,
      ly: 80,
      lanchor: "end",
    },
    { from: "a", to: "p", tf: 0.1739 },
    { from: "b", to: "p", ff: 0.1944, tf: 0.913 },
    { from: "p", to: "s", label: "Synchronous replication" },
  ],
  // Phones: AZ A and B side by side; AZ C sits beside the standby, reached through the right gutter.
  narrow: {
    w: 340,
    h: 338,
    nodes: {
      l: { x: 26, y: 4, w: 288, h: 44 },
      a: { x: 26, y: 92, w: 132, h: 48 },
      b: { x: 182, y: 92, w: 132, h: 48 },
      p: { x: 26, y: 184, w: 200, h: 52 },
      s: { x: 26, y: 280, w: 150, h: 52 },
      c: { x: 198, y: 282, w: 116, h: 48 },
    },
    edges: [
      { ff: 0.2292 },
      { ff: 0.7708 },
      { fromSide: "r", toSide: "r" },
      { tf: 0.33 },
      { ff: 0.1667, tf: 0.89 },
      { ff: 0.375 },
    ],
  },
  modes: [
    {
      id: "normal",
      group: "Traffic",
      label: "All zones up",
      on: ["l", "a", "b", "c", "p", "s"],
      caption:
        "An application runs in three Availability Zones behind a regional load balancer. Spreading compute across two or more zones lets a service survive a zone failure.",
    },
    {
      id: "fail",
      group: "Traffic",
      label: "AZ C fails",
      on: ["l", "a", "b", "p", "s"],
      caption:
        "One zone loses power, and the regional load balancer stops sending new traffic there. The other two zones can keep serving if they have enough spare capacity and can still reach the database.",
    },
    {
      id: "sync",
      group: "Data",
      label: "Synchronous write",
      on: ["a", "b", "p", "s"],
      caption:
        "The primary waits for the standby to confirm a write before acknowledging it, which can give RPO near zero for acknowledged writes. The wait makes writes slower: inter-AZ latency can be around 1 to 2 ms on some paths, so measure the actual round trip.",
    },
  ],
};

export default spec;
