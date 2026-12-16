/**
 * Replaces the forward-versus-reverse proxy subgraphs (concepts.md "Reverse
 * proxy versus forward proxy"). Detail lines and captions come from the
 * section's two opening examples and its comparison table.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/32-forward-reverse-proxy",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A proxy represents the client or the service",
  source: { kind: "mermaid", hash: "770fc0746c5be99c", heading: "Reverse proxy versus forward proxy" },
  w: 690,
  h: 300,
  groups: [
    { id: "fwd", label: "Forward proxy represents the client", x: 2, y: 4, w: 686, h: 110 },
    { id: "rev", label: "Reverse proxy represents the service", x: 2, y: 130, w: 686, h: 166 },
  ],
  nodes: [
    { id: "fc", x: 16, y: 42, w: 160, h: 44, shape: "pill", lines: ["Company laptop"] },
    { id: "fp", x: 232, y: 30, w: 200, h: 68, lines: ["Corporate proxy", "connects on the", "laptop's behalf"] },
    { id: "site", x: 488, y: 30, w: 186, h: 68, lines: ["External site", "sees the proxy as", "its network peer"] },
    { id: "user", x: 16, y: 182, w: 160, h: 44, shape: "pill", lines: ["Internet client"] },
    { id: "rp", x: 232, y: 170, w: 200, h: 68, lines: ["api.example.com", "one public entry point", "picks the backend"] },
    { id: "a1", x: 488, y: 156, w: 186, h: 44, lines: ["App 1"] },
    { id: "a2", x: 488, y: 232, w: 186, h: 44, lines: ["App 2"] },
  ],
  edges: [
    { from: "fc", to: "fp" },
    { from: "fp", to: "site" },
    { from: "user", to: "rp" },
    { from: "rp", to: "a1" },
    { from: "rp", to: "a2" },
  ],
  // Phones: each group becomes a column; the two apps sit side by side.
  narrow: {
    w: 340,
    h: 560,
    groups: [
      { id: "fwd", label: "Forward proxy represents the client", x: 6, y: 4, w: 328, h: 272 },
      { id: "rev", label: "Reverse proxy represents the service", x: 6, y: 292, w: 328, h: 262 },
    ],
    nodes: {
      fc: { x: 26, y: 30, w: 288, h: 44 },
      fp: { x: 26, y: 100, w: 288, h: 68 },
      site: { x: 26, y: 194, w: 288, h: 68 },
      user: { x: 26, y: 318, w: 288, h: 44 },
      rp: { x: 26, y: 388, w: 288, h: 68 },
      a1: { x: 26, y: 496, w: 132, h: 44 },
      a2: { x: 182, y: 496, w: 132, h: 44 },
    },
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Show",
      label: "Both",
      on: ["fc", "fp", "site", "user", "rp", "a1", "a2"],
      caption:
        "Both proxies sit between a client and a destination. A forward proxy represents the client; a reverse proxy represents the service.",
    },
    {
      id: "forward",
      group: "Show",
      label: "Forward proxy",
      on: ["fc", "fp", "site"],
      caption:
        "The laptop sends its request to a proxy, which connects to the external site on its behalf. The client or its network administrator sets it up, and the destination sees the proxy as its immediate network peer.",
    },
    {
      id: "reverse",
      group: "Show",
      label: "Reverse proxy",
      on: ["user", "rp", "a1", "a2"],
      caption:
        "The connection for api.example.com ends at a proxy, which chooses App 1 or App 2. The service operator sets it up, and the client sees one public entry point for the service.",
    },
  ],
};

export default spec;
