/**
 * Replaces the single-leader replication flowchart (concepts.md "Single
 * leader: one authority orders writes"). Writes enter from the top and fan out
 * to the followers; eligible reads arrive from below, so the two paths never
 * cross. Captions quote the paragraph before the figure, the section's order
 * 9001 example (its leader and follower letters dropped, since this figure
 * names the followers A and B) and its write-bottleneck sentence.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/14-single-leader",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "One leader orders the writes",
  source: { kind: "mermaid", hash: "b60f1c70fc3917ec", heading: "Single leader: one authority orders writes" },
  w: 380,
  h: 288,
  nodes: [
    { id: "writes", x: 145, y: 4, w: 90, h: 44, shape: "pill", lines: ["Writes"] },
    { id: "leader", x: 100, y: 78, w: 180, h: 44, lines: ["Leader orders changes"] },
    { id: "a", x: 4, y: 160, w: 100, h: 44, lines: ["Follower A"] },
    { id: "b", x: 276, y: 160, w: 100, h: 44, lines: ["Follower B"] },
    { id: "reads", x: 110, y: 240, w: 160, h: 44, shape: "pill", lines: ["Eligible read traffic"] },
  ],
  edges: [
    { from: "writes", to: "leader", d: "M190 48 V76" },
    { from: "leader", to: "a", d: "M100 100 H54 V158" },
    { from: "leader", to: "b", d: "M280 100 H326 V158" },
    { from: "reads", to: "a", d: "M110 262 H54 V206" },
    { from: "reads", to: "b", d: "M270 262 H326 V206" },
  ],
  // Phones: the same diamond, tightened to 340.
  narrow: {
    w: 340,
    h: 288,
    nodes: {
      writes: { x: 125, y: 4, w: 90, h: 44 },
      leader: { x: 80, y: 78, w: 180, h: 44 },
      a: { x: 4, y: 160, w: 100, h: 44 },
      b: { x: 236, y: 160, w: 100, h: 44 },
      reads: { x: 90, y: 240, w: 160, h: 44 },
    },
    edges: [
      { d: "M170 48 V76" },
      { d: "M80 100 H54 V158" },
      { d: "M260 100 H286 V158" },
      { d: "M90 262 H54 V206" },
      { d: "M250 262 H286 V206" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Follow",
      label: "Writes and reads",
      on: ["writes", "leader", "a", "b", "reads"],
      caption:
        "In leader-follower replication, one leader accepts writes for the data it owns. Followers receive a replication stream.",
    },
    {
      id: "writes",
      group: "Follow",
      label: "Writes",
      on: ["writes", "leader", "a", "b"],
      caption:
        "Suppose the leader accepts order 9001 as paid, and the followers copy that change. A follower cannot independently set a competing order status through the ordinary follower path.",
    },
    {
      id: "reads",
      group: "Follow",
      label: "Reads",
      on: ["reads", "a", "b"],
      caption:
        "Followers can serve eligible read traffic. One leader still remains a write bottleneck for its shard, even with many read replicas.",
    },
  ],
};

export default spec;
