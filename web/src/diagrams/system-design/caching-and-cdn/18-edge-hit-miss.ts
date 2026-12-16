/**
 * Replaces the edge hit / miss flowchart (concepts.md "Follow an edge hit and
 * an edge miss"). Modes follow the three outcomes; the 3D globe traces the
 * same legs: Tokyo user to the Tokyo edge, the edge to a regional parent
 * (tiered caching, from the next paragraph), the parent to the origin in US
 * East. Tokyo and US East are from the section; the parent's place is not
 * (a regional parent near the edge, so one view frames the long leg's ends).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/18-edge-hit-miss",
  topic: "caching-and-cdn",
  family: "flow",
  title: "An edge hit, a parent fill, or a trip to the origin",
  source: { kind: "mermaid", hash: "3a852a869163a5c7", heading: "Follow an edge hit and an edge miss" },
  w: 600,
  h: 336,
  nodes: [
    { id: "user", x: 180, y: 4, w: 130, h: 44, shape: "pill", lines: ["User in Tokyo"] },
    { id: "edge", x: 160, y: 76, w: 170, h: 60, shape: "decision", lines: ["Usable edge copy?"] },
    { id: "hit", x: 384, y: 78, w: 212, h: 56, tone: "ok", lines: ["Return locally", "illustrative latency 5–20 ms"] },
    { id: "parent", x: 150, y: 176, w: 190, h: 60, shape: "decision", lines: ["Usable parent copy?"] },
    { id: "fill", x: 384, y: 178, w: 212, h: 56, tone: "ok", lines: ["Fill the edge", "and return the response"] },
    { id: "origin", x: 160, y: 276, w: 170, h: 56, lines: ["Fetch from origin", "in US East"] },
  ],
  edges: [
    { from: "user", to: "edge", d: "M245 48 V74" },
    { from: "edge", to: "hit", label: "Yes", d: "M330 106 H382", lx: 356, ly: 99, lanchor: "middle" },
    { from: "edge", to: "parent", label: "No", d: "M245 136 V174", lx: 253, ly: 159, lanchor: "start" },
    { from: "parent", to: "fill", label: "Yes", d: "M340 206 H382", lx: 361, ly: 199, lanchor: "middle" },
    { from: "parent", to: "origin", label: "No", d: "M245 236 V274", lx: 253, ly: 259, lanchor: "start" },
    { from: "origin", to: "fill", d: "M330 304 H490 V236" },
  ],
  // Phones: one column; each "No" takes a gutter (right, then left) so nothing crosses a box.
  narrow: {
    w: 340,
    h: 510,
    nodes: {
      user: { x: 105, y: 4, w: 130, h: 40 },
      edge: { x: 85, y: 70, w: 170, h: 56 },
      hit: { x: 64, y: 166, w: 212, h: 56 },
      parent: { x: 75, y: 256, w: 190, h: 56 },
      fill: { x: 64, y: 352, w: 212, h: 56 },
      origin: { x: 85, y: 448, w: 170, h: 56 },
    },
    edges: [
      { d: "M170 44 V68" },
      { d: "M170 126 V164", lx: 178, ly: 150, lanchor: "start" },
      { d: "M255 98 H318 V284 H267", lx: 286, ly: 91, lanchor: "middle" },
      { d: "M170 312 V350", lx: 178, ly: 336, lanchor: "start" },
      { d: "M75 284 H22 V476 H83", lx: 48, ly: 277, lanchor: "middle" },
      { d: "M170 448 V410" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "All paths",
      on: ["user", "edge", "hit", "parent", "fill", "origin"],
      caption:
        "A user in Tokyo requests an image whose authoritative copy lives in US East. A usable edge copy answers locally; otherwise a parent or the origin fills the edge.",
    },
    {
      id: "hit",
      group: "Path",
      label: "Edge hit",
      on: ["user", "edge", "hit"],
      caption: "With a CDN, a Tokyo edge server may return the image locally. The 5–20 ms figure is an example, not a global promise: the user's network still matters.",
    },
    {
      id: "parent",
      group: "Path",
      label: "Parent fill",
      on: ["user", "edge", "parent", "fill"],
      caption: "With tiered caching, an edge PoP fetches from a regional parent or origin shield, so many edges can reuse one parent copy.",
    },
    {
      id: "origin",
      group: "Path",
      label: "Origin fetch",
      on: ["user", "edge", "parent", "origin", "fill"],
      caption: "Without a nearby copy, the request must cross a long network path to the origin in US East, and the response fills the edge on its way back.",
    },
  ],
  view3d: {
    family: "globe",
    sites: {
      user: { lat: 35.68, lon: 139.69, label: "User in Tokyo", eyebrow: "Client", anchor: [1.06, -0.4] },
      edge: { lat: 35.55, lon: 139.95, label: "Tokyo edge", eyebrow: "CDN PoP", anchor: [-0.06, 0.75] },
      parent: { lat: 37.57, lon: 126.98, label: "Regional parent", eyebrow: "Shield", illustrative: true, anchor: [1.06, 1.15] },
      origin: { lat: 38.9, lon: -77.4, label: "Origin in US East", eyebrow: "Origin", anchor: [-0.06, 0.5] },
    },
    legs: {
      all: [
        ["user", "edge"],
        ["edge", "parent"],
        ["parent", "origin"],
      ],
      hit: [["user", "edge"]],
      parent: [
        ["user", "edge"],
        ["edge", "parent"],
      ],
      origin: [
        ["user", "edge"],
        ["edge", "parent"],
        ["parent", "origin"],
      ],
    },
  },
  text: [
    "A user in Tokyo asks the CDN for an image. If the Tokyo edge has a usable copy, it returns locally (illustrative latency 5–20 ms).",
    "If not, and a regional parent has a usable copy, the parent fills the edge and the edge returns the response.",
    "If the parent has no usable copy either, the request goes to the origin in US East, and the response fills the edge.",
    "Tokyo and US East are from the section; the parent's location on the globe is illustrative.",
  ],
};

export default spec;
