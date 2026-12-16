/**
 * Replaces the L1-caching flowchart (concepts.md "L1 caching: absorb reads
 * inside each application"). Drawn left to right so the long refresh labels
 * sit on their own horizontal runs into the shared cache (top, side, bottom).
 * Captions come from that subsection's 63-server example and its coherence
 * warning. Phones: apps in a column fed by a left rail; each refresh runs
 * along its own band under its app, then down a right rail.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/17-l1-absorb",
  topic: "caching-and-cdn",
  family: "flow",
  title: "L1 copies absorb reads inside each app",
  source: { kind: "mermaid", hash: "ae9aa990f9303a01", heading: "L1 caching: absorb reads inside each application" },
  w: 680,
  h: 238,
  nodes: [
    { id: "traffic", x: 4, y: 84, w: 140, h: 72, shape: "pill", lines: ["24,000 reads/s", "spread across", "the app fleet"] },
    { id: "a", x: 184, y: 8, w: 130, h: 56, lines: ["App A", "local L1 copy"] },
    { id: "b", x: 184, y: 92, w: 130, h: 56, lines: ["App B", "local L1 copy"] },
    { id: "rest", x: 184, y: 176, w: 130, h: 56, lines: ["Other apps", "local L1 copies"] },
    { id: "shared", x: 506, y: 92, w: 170, h: 56, shape: "store", lines: ["Shared cache", "about 63 reads/s total"] },
  ],
  edges: [
    { from: "traffic", to: "a", ff: 0.25 },
    { from: "traffic", to: "b" },
    { from: "traffic", to: "rest", ff: 0.75 },
    { from: "a", to: "shared", label: "Refresh about once per second", d: "M314 36 H591 V90", lx: 452, ly: 30 },
    { from: "b", to: "shared", label: "Refresh about once per second" },
    { from: "rest", to: "shared", label: "Same policy", d: "M314 204 H591 V150", lx: 452, ly: 198 },
  ],
  narrow: {
    w: 340,
    h: 482,
    nodes: {
      traffic: { x: 44, y: 6, w: 150, h: 72 },
      a: { x: 50, y: 106, w: 130, h: 56 },
      b: { x: 50, y: 210, w: 130, h: 56 },
      rest: { x: 50, y: 314, w: 130, h: 56 },
      shared: { x: 110, y: 420, w: 170, h: 56 },
    },
    // The three reads share the left rail and the three refreshes the right one; each set always lights together.
    edges: [
      { d: "M44 42 H24 V134 H48" },
      { d: "M44 42 H24 V238 H48" },
      { d: "M44 42 H24 V342 H48" },
      { d: "M115 162 V186 H322 V448 H282", lx: 218, ly: 180 },
      { d: "M115 266 V290 H322 V448 H282", lx: 218, ly: 284 },
      { d: "M115 370 V394 H322 V448 H282", lx: 218, ly: 388 },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Whole fleet",
      on: ["traffic", "a", "b", "rest", "shared"],
      caption:
        "Instead of sending every read to the shared cache, keep the hot value in each application's local memory. The price is coherence: every process has its own potentially old copy.",
    },
    {
      id: "local",
      group: "Follow",
      label: "Local reads",
      on: ["traffic", "a", "b", "rest"],
      caption:
        "Suppose the timeline has 63 application servers. Each keeps the key for 1 s and coalesces its own misses, so reads are absorbed inside each application.",
    },
    {
      id: "refresh",
      group: "Follow",
      label: "Refreshes",
      on: ["a", "b", "rest", "shared"],
      caption:
        "With continuous demand and no intervening invalidations, the shared cache receives roughly one fetch per server per second: about 63 rather than 24,000. Jitter local refreshes to avoid synchronized bursts.",
    },
  ],
};

export default spec;
