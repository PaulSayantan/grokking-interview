/**
 * Replaces the topic's opening request-path flowchart (above the first
 * section). Captions come from the intro paragraph and the diagram's own
 * node labels.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/01-request-path",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "One request path through every layer",
  source: { kind: "mermaid", hash: "0a471ddcad174c24", heading: "Scalability and Load Balancing" },
  w: 690,
  h: 322,
  nodes: [
    { id: "cli", x: 4, y: 14, w: 120, h: 60, shape: "pill", lines: ["Clients"] },
    { id: "dns", x: 148, y: 14, w: 226, h: 60, lines: ["DNS or GSLB", "choose a region"] },
    { id: "edge", x: 398, y: 6, w: 288, h: 76, lines: ["Anycast edge and CDN", "cache, terminate TLS,", "scrub DDoS traffic"] },
    { id: "l4", x: 4, y: 118, w: 200, h: 72, lines: ["L4 load balancer", "place connections"] },
    { id: "l7", x: 228, y: 118, w: 210, h: 72, lines: ["L7 proxy", "route requests, retry,", "and enforce policy"] },
    { id: "app", x: 462, y: 118, w: 224, h: 72, lines: ["Application fleet", "stateless"] },
    { id: "cache", x: 4, y: 236, w: 200, h: 60, lines: ["Cache", "absorb repeated reads"] },
    { id: "queue", x: 228, y: 236, w: 210, h: 60, lines: ["Queue", "smooth write spikes"] },
    { id: "data", x: 462, y: 236, w: 224, h: 60, shape: "store", lines: ["Data tier", "primary, replicas, or shards"] },
  ],
  edges: [
    { from: "cli", to: "dns" },
    { from: "dns", to: "edge" },
    { from: "edge", to: "l4", d: "M542 82 V100 H104 V116" },
    { from: "l4", to: "l7" },
    { from: "l7", to: "app" },
    { from: "app", to: "cache", d: "M478 190 V200 H104 V234" },
    { from: "cache", to: "data", label: "Cache miss", d: "M104 296 V312 H574 V298", lx: 339, ly: 307 },
    { from: "app", to: "queue", label: "Delay-tolerant write", d: "M502 190 V222 H333 V234", lx: 417, ly: 217 },
    { from: "queue", to: "data" },
    { from: "app", to: "data", label: "Synchronous write", d: "M652 190 V234", lx: 600, ly: 217 },
  ],
  // Phones: one column; the three data-tier links take the side gutters.
  narrow: {
    w: 340,
    h: 650,
    nodes: {
      cli: { x: 26, y: 4, w: 274, h: 40 },
      dns: { x: 26, y: 62, w: 274, h: 52 },
      edge: { x: 26, y: 132, w: 274, h: 68 },
      l4: { x: 26, y: 218, w: 274, h: 52 },
      l7: { x: 26, y: 288, w: 274, h: 68 },
      app: { x: 26, y: 374, w: 274, h: 52 },
      cache: { x: 26, y: 444, w: 274, h: 52 },
      queue: { x: 26, y: 514, w: 274, h: 52 },
      data: { x: 26, y: 584, w: 274, h: 56 },
    },
    edges: [
      null,
      null,
      null,
      null,
      null,
      null,
      { fromSide: "r", toSide: "r", tf: 0.3 },
      { fromSide: "l", toSide: "l" },
      null,
      { d: "M300 400 H334 V626 H302", lx: 330, ly: 513, lrot: true },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Whole path",
      on: ["cli", "dns", "edge", "l4", "l7", "app", "cache", "queue", "data"],
      caption:
        "These mechanisms can appear together in one request path: global routing, the edge, two balancing layers, a stateless fleet, and the data tier behind it.",
    },
    {
      id: "hit",
      group: "Follow",
      label: "CDN hit",
      on: ["cli", "dns", "edge"],
      caption: "A CDN cache hit can end the request at the edge.",
    },
    {
      id: "miss",
      group: "Follow",
      label: "Miss to origin",
      on: ["cli", "dns", "edge", "l4", "l7", "app"],
      caption:
        "A miss can continue to the origin. The L4 balancer places the connection, the L7 proxy routes the request, and the stateless fleet serves it.",
    },
    {
      id: "read",
      group: "Data",
      label: "Cached read",
      on: ["app", "cache", "data"],
      edges: [5, 6],
      caption: "The cache absorbs repeated reads; only a cache miss continues to the data tier.",
    },
    {
      id: "queue",
      group: "Data",
      label: "Queued write",
      on: ["app", "queue", "data"],
      edges: [7, 8],
      caption: "A delay-tolerant write goes through the queue, which smooths write spikes before they reach the data tier.",
    },
    {
      id: "sync",
      group: "Data",
      label: "Synchronous write",
      on: ["app", "data"],
      caption: "A synchronous write goes straight to the data tier: a primary, replicas, or shards.",
    },
  ],
};

export default spec;
