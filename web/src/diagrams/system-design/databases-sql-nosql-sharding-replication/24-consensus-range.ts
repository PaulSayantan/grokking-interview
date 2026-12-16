/**
 * Replaces the range-consensus flowchart (concepts.md "Replicate each range
 * through consensus"). Modes show which majority accepts the log entry: a
 * local one (leader and replica A in US East), one that spans the US and
 * Europe ("First locate the quorum": about 80–150 ms per commit), and the
 * loss of US East, which leaves replica B without a majority ("Three copies in
 * one region do not protect against losing that region"). The globe traces
 * the same legs; every placement is illustrative, since the prose names only
 * "US" and "Europe".
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/24-consensus-range",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Which majority accepts the log entry?",
  source: { kind: "mermaid", hash: "694fec53cd17116a", heading: "Replicate each range through consensus" },
  w: 440,
  h: 366,
  nodes: [
    { id: "write", x: 140, y: 4, w: 160, h: 40, shape: "pill", lines: ["Write to one range"] },
    { id: "leader", x: 130, y: 72, w: 180, h: 44, lines: ["Current range leader"] },
    { id: "a", x: 70, y: 148, w: 130, h: 44, lines: ["Replica A"] },
    { id: "b", x: 240, y: 148, w: 130, h: 44, lines: ["Replica B"] },
    { id: "commit", x: 105, y: 224, w: 230, h: 56, lines: ["Required majority accepts", "the log entry"] },
    { id: "done", x: 95, y: 308, w: 250, h: 56, tone: "ok", lines: ["Commit can proceed", "under the transaction protocol"] },
  ],
  edges: [
    { from: "write", to: "leader", d: "M220 44 V70" },
    { from: "leader", to: "a", d: "M190 116 V130 H135 V146" },
    { from: "leader", to: "b", d: "M250 116 V130 H305 V146" },
    { from: "a", to: "commit", d: "M135 192 V222" },
    { from: "b", to: "commit", d: "M305 192 V222" },
    { from: "commit", to: "done", d: "M220 280 V306" },
  ],
  narrow: {
    w: 340,
    h: 366,
    nodes: {
      write: { x: 90, y: 4, w: 160, h: 40 },
      leader: { x: 80, y: 72, w: 180, h: 44 },
      a: { x: 22, y: 148, w: 130, h: 44 },
      b: { x: 188, y: 148, w: 130, h: 44 },
      commit: { x: 55, y: 224, w: 230, h: 56 },
      done: { x: 45, y: 308, w: 250, h: 56 },
    },
    edges: [
      { d: "M170 44 V70" },
      { d: "M140 116 V130 H87 V146" },
      { d: "M200 116 V130 H253 V146" },
      { d: "M87 192 V222" },
      { d: "M253 192 V222" },
      { d: "M170 280 V306" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Majority",
      label: "All paths",
      on: ["write", "leader", "a", "b", "commit", "done"],
      caption:
        "A range commonly has around 3–5 replicas, depending on policy and failure goals. A consensus protocol orders its changes through an appropriate quorum.",
    },
    {
      id: "local",
      group: "Majority",
      label: "Local majority",
      on: ["write", "leader", "a", "commit", "done"],
      caption:
        "If a local majority is sufficient, every commit does not need that same remote wait. Replica placement and failure policy determine the path.",
    },
    {
      id: "remote",
      group: "Majority",
      label: "Majority spans regions",
      on: ["write", "leader", "b", "commit", "done"],
      caption:
        "If the required majority spans US and Europe, a commit may pay a round trip on the order of 80–150 ms across those locations, plus other work.",
    },
    {
      id: "region",
      group: "Majority",
      label: "Lose US East",
      on: ["b"],
      caption:
        "A full zone or region outage is survivable only if replica placement and quorum rules still leave a functioning majority. Losing US East here leaves only replica B, which is not a majority.",
    },
  ],
  view3d: {
    family: "globe",
    sites: {
      write: { lat: 40.7, lon: -74.0, label: "Client in US East", eyebrow: "Write", illustrative: true, anchor: [-0.06, -0.3] },
      leader: { lat: 38.9, lon: -77.4, label: "Range leader, US East", eyebrow: "Leader", illustrative: true, anchor: [1.06, -1.5] },
      a: { lat: 40.0, lon: -83.0, label: "Replica A, US East", eyebrow: "Replica", illustrative: true, anchor: [1.06, 1.15] },
      b: { lat: 50.1, lon: 8.7, label: "Replica B in Europe", eyebrow: "Replica", illustrative: true, anchor: [-0.06, 1.15] },
    },
    legs: {
      all: [
        ["write", "leader"],
        ["leader", "a"],
        ["leader", "b"],
      ],
      local: [
        ["write", "leader"],
        ["leader", "a"],
      ],
      remote: [
        ["write", "leader"],
        ["leader", "b"],
      ],
      region: [],
    },
    failing: {
      region: [
        ["b", "leader"],
        ["b", "a"],
      ],
    },
  },
  text: [
    "A write to one range goes to the current range leader, which replicates the log entry to replicas A and B.",
    "When the required majority accepts the log entry, the commit can proceed under the transaction protocol.",
    "With the leader and replica A in US East, a local majority avoids the remote wait; a majority that must include replica B in Europe may pay about 80–150 ms per commit.",
    "Losing US East leaves only replica B, which is not a majority. All placements on the globe are illustrative.",
  ],
};

export default spec;
