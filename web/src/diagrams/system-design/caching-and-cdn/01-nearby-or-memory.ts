/**
 * Replaces the "nearby copy or memory" flowchart (concepts.md "Put the latency
 * numbers in order"). Captions quote the paragraph under the diagram and the
 * section's two sources of saving (avoid distance, avoid work); the 150–250 ms
 * round trip is the latency table's approximate value. Yes branches run right,
 * No branches run down (wide) or up the right gutter (phones).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/01-nearby-or-memory",
  topic: "caching-and-cdn",
  family: "flow",
  title: "One copy saves distance, the other saves backend work",
  source: { kind: "mermaid", hash: "71ee7fb404cd02ef", heading: "Put the latency numbers in order" },
  w: 494,
  h: 378,
  nodes: [
    { id: "req", x: 54, y: 4, w: 140, h: 44, shape: "pill", lines: ["Request arrives"] },
    { id: "near", x: 17, y: 74, w: 214, h: 48, shape: "decision", lines: ["Can a nearby copy answer?"] },
    { id: "edge", x: 290, y: 70, w: 200, h: 56, tone: "ok", lines: ["CDN hit", "avoid the distant origin"] },
    { id: "app", x: 4, y: 162, w: 240, h: 48, lines: ["Request reaches the application"] },
    { id: "cached", x: 26, y: 236, w: 196, h: 48, shape: "decision", lines: ["Is the result in memory?"] },
    { id: "mem", x: 290, y: 232, w: 200, h: 56, tone: "ok", lines: ["Memory hit", "avoid query or computation"] },
    { id: "backend", x: 4, y: 324, w: 240, h: 48, lines: ["Read or compute at the backend"] },
  ],
  edges: [
    { from: "req", to: "near" },
    { from: "near", to: "edge", label: "Yes" },
    { from: "near", to: "app", label: "No" },
    { from: "app", to: "cached" },
    { from: "cached", to: "mem", label: "Yes" },
    { from: "cached", to: "backend", label: "No" },
  ],
  // Phones: one column; each hit sits under its question, and each No skips it through the right gutter.
  narrow: {
    w: 340,
    h: 544,
    nodes: {
      req: { x: 90, y: 6, w: 160, h: 44 },
      near: { x: 26, y: 76, w: 288, h: 48 },
      edge: { x: 26, y: 164, w: 288, h: 56 },
      app: { x: 26, y: 246, w: 288, h: 48 },
      cached: { x: 26, y: 320, w: 288, h: 48 },
      mem: { x: 26, y: 408, w: 288, h: 56 },
      backend: { x: 26, y: 490, w: 288, h: 48 },
    },
    edges: [null, null, { fromSide: "r", toSide: "r" }, null, null, { fromSide: "r", toSide: "r" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Both caches",
      on: ["req", "near", "edge", "app", "cached", "mem", "backend"],
      caption:
        "A CDN and an application cache solve different parts of the same request. One saves distance, the other saves backend work, and a system may need both.",
    },
    {
      id: "cdn",
      group: "Path",
      label: "CDN hit",
      on: ["req", "near", "edge"],
      caption:
        "The cache avoids distance: a nearby CDN can answer without sending the request across an ocean. A round trip from the US to India or Australia takes roughly 150–250 ms, a major reason to use a CDN or edge service.",
    },
    {
      id: "mem",
      group: "Path",
      label: "Memory hit",
      on: ["req", "near", "app", "cached", "mem"],
      caption:
        "The cache avoids work: it can skip a database query, a disk read, an expensive calculation, or page rendering. Suppose a product page's database query takes 50 ms; a cached answer takes 1 ms.",
    },
    {
      id: "miss",
      group: "Path",
      label: "Neither",
      on: ["req", "near", "app", "cached", "backend"],
      caption:
        "With no nearby copy and no result in memory, the request reaches the application and is read or computed at the backend.",
    },
  ],
};

export default spec;
