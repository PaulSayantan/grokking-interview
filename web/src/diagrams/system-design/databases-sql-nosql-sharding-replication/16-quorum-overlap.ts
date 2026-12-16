/**
 * Replaces the leaderless quorum flowchart (concepts.md "Leaderless: contact a
 * set of replicas"). The write reaches A and B; C has no incoming edge, which
 * is the point. The read set (B, C) shares B with the write set. Captions use
 * the section's N = 3, W = 2, R = 2 block and its order 9001 example (V1
 * created, V2 paid). The W/R sliders are the controller's quorum sim.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/16-quorum-overlap",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "W + R > N: the read set overlaps the write set",
  source: { kind: "mermaid", hash: "65764117c366e993", heading: "Leaderless: contact a set of replicas" },
  w: 418,
  h: 354,
  nodes: [
    { id: "write", x: 39, y: 6, w: 190, h: 56, shape: "pill", lines: ["Write V2", "acknowledged by A and B"] },
    { id: "a", x: 4, y: 102, w: 110, h: 56, shape: "store", lines: ["Replica A", "V2"] },
    { id: "b", x: 154, y: 102, w: 110, h: 56, shape: "store", lines: ["Replica B", "V2"] },
    { id: "c", x: 304, y: 96, w: 110, h: 68, shape: "store", tone: "warn", lines: ["Replica C", "may still", "have V1"] },
    { id: "read", x: 209, y: 198, w: 150, h: 48, lines: ["Read from B and C"] },
    {
      id: "resolve",
      x: 199,
      y: 280,
      w: 170,
      h: 68,
      tone: "ok",
      lines: ["Overlap exposes V2", "with appropriate", "version comparison"],
    },
  ],
  edges: [
    { from: "write", to: "a", d: "M59 62 V100" },
    { from: "write", to: "b", d: "M209 62 V100" },
    { from: "c", to: "read", d: "M332 164 V196" },
    { from: "b", to: "read", d: "M236 158 V196" },
    { from: "read", to: "resolve", d: "M284 246 V278" },
  ],
  narrow: {
    w: 340,
    h: 336,
    nodes: {
      write: { x: 20, y: 4, w: 190, h: 56 },
      a: { x: 18, y: 90, w: 86, h: 56 },
      b: { x: 127, y: 90, w: 86, h: 56 },
      c: { x: 236, y: 84, w: 86, h: 68 },
      read: { x: 150, y: 182, w: 150, h: 48 },
      resolve: { x: 140, y: 262, w: 170, h: 68 },
    },
    edges: [
      { d: "M61 60 V88" },
      { d: "M170 60 V88" },
      { d: "M268 152 V180" },
      { d: "M182 146 V180" },
      { d: "M225 230 V260" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Step",
      label: "Quorum",
      on: ["write", "a", "b", "c", "read", "resolve"],
      caption:
        "With N = 3 replicas, W = 2 write acknowledgements and R = 2 read responses, W + R > N. Any two-member read set overlaps any two-member acknowledged write set within that same fixed three-replica group.",
    },
    {
      id: "write",
      group: "Step",
      label: "Write W = 2",
      on: ["write", "a", "b"],
      caption:
        "For order 9001, let V1 mean created and V2 mean paid. A and B acknowledge V2, so the write is acknowledged while C may still hold V1.",
    },
    {
      id: "read",
      group: "Step",
      label: "Read R = 2",
      on: ["b", "c", "read", "resolve"],
      caption:
        "A later read from B and C can discover V2 even if C still holds V1, because B is in both sets. A read of C alone can miss it.",
    },
  ],
};

export default spec;
