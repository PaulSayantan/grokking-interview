/**
 * Replaces the Anycast route flowchart (concepts.md "Route a stable address
 * with Anycast"). Two modes: the normally selected route, and the alternative
 * after PoP A withdraws. Captions come from that section's prose.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/42-anycast-routes",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "One Anycast address, announced from two PoPs",
  source: { kind: "mermaid", hash: "e2c5fbd82c0d912d", heading: "Route a stable address with Anycast" },
  w: 600,
  h: 272,
  nodes: [
    { id: "c", x: 170, y: 6, w: 260, h: 44, shape: "pill", lines: ["Client connects to the same IP"] },
    { id: "r", x: 180, y: 74, w: 240, h: 56, lines: ["Network selects a BGP route", "routers use network policy"] },
    { id: "a", x: 10, y: 210, w: 250, h: 56, lines: ["PoP A", "announces the prefix"] },
    { id: "b", x: 340, y: 210, w: 250, h: 56, lines: ["PoP B", "announces the same prefix"] },
  ],
  edges: [
    { from: "c", to: "r" },
    { from: "r", to: "a", label: "Normally selected route", ff: 0.3, lx: 245, ly: 163, lanchor: "end" },
    { from: "r", to: "b", label: "Alternative after A withdraws", ff: 0.7, lx: 355, ly: 163, lanchor: "start" },
  ],
  // Phones: one column; the alternative route takes the right gutter.
  narrow: {
    w: 340,
    h: 310,
    nodes: {
      c: { x: 26, y: 4, w: 288, h: 44 },
      r: { x: 26, y: 70, w: 288, h: 56 },
      a: { x: 26, y: 170, w: 288, h: 56 },
      b: { x: 26, y: 248, w: 288, h: 56 },
    },
    edges: [null, { ff: 0.25, tf: 0.25 }, { fromSide: "r", toSide: "r" }],
  },
  modes: [
    {
      id: "normal",
      group: "Route",
      label: "Normal",
      on: ["c", "r", "a"],
      caption:
        "Several locations announce the same IP prefix through BGP. Routers use network policy to choose a reachable route, which can lead to a nearby PoP by network path.",
    },
    {
      id: "withdraw",
      group: "Route",
      label: "PoP A withdraws",
      on: ["c", "r", "b"],
      caption:
        "If a failed PoP withdraws its route, traffic can move after networks learn the change. The new PoP may lack the connection state for an existing flow, so long-lived connections can reset.",
    },
  ],
};

export default spec;
