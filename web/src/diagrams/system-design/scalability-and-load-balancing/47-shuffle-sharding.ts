/**
 * Replaces the shuffle-sharding flowchart (concepts.md "Reducing overlap with
 * shuffle sharding"). Modes follow each tenant's pair of cells; the 28 pairs
 * and 1 / 28 (about 3.6%) come from the section's eight-cell example.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/47-shuffle-sharding",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A shared cell fails, but Tenant B keeps one healthy cell",
  source: { kind: "mermaid", hash: "96e330e0de4200f8", heading: "Reducing overlap with shuffle sharding" },
  w: 690,
  h: 164,
  nodes: [
    { id: "a", x: 127, y: 8, w: 200, h: 52, lines: ["Tenant A", "uses Cells 1 and 2"] },
    { id: "b", x: 366, y: 8, w: 200, h: 52, lines: ["Tenant B", "uses Cells 2 and 3"] },
    { id: "c1", x: 20, y: 106, w: 180, h: 52, tone: "bad", lines: ["Cell 1 fails"] },
    { id: "c2", x: 255, y: 106, w: 180, h: 52, tone: "bad", lines: ["Cell 2 fails"] },
    { id: "c3", x: 490, y: 106, w: 196, h: 52, tone: "ok", lines: ["Cell 3", "can still serve Tenant B"] },
  ],
  edges: [
    { from: "a", to: "c1", ff: 0.115, tf: 0.7222 },
    { from: "a", to: "c2", ff: 0.865, tf: 0.25 },
    { from: "b", to: "c2", ff: 0.12, tf: 0.75 },
    { from: "b", to: "c3", ff: 0.87, tf: 0.2551 },
  ],
  // Phones: tenants side by side, the failed pair below, Cell 3 on its own row.
  narrow: {
    w: 340,
    h: 246,
    nodes: {
      a: { x: 4, y: 4, w: 156, h: 52 },
      b: { x: 180, y: 4, w: 156, h: 52 },
      c1: { x: 4, y: 96, w: 100, h: 52 },
      c2: { x: 126, y: 96, w: 100, h: 52 },
      c3: { x: 150, y: 188, w: 186, h: 52 },
    },
    edges: [
      { ff: 0.2949, tf: 0.46 },
      { ff: 0.8718, tf: 0.14 },
      { ff: 0.1667, tf: 0.8 },
      { ff: 0.7692, tf: 0.8065 },
    ],
  },
  modes: [
    {
      id: "both",
      group: "Tenant",
      label: "Both tenants",
      on: ["a", "b", "c1", "c2", "c3"],
      caption:
        "With eight worker cells and two per customer, there are 28 possible pairs. If selections are independent and uniform, a second customer has a 1 / 28, or about 3.6%, chance of getting the first customer's exact pair.",
    },
    {
      id: "a",
      group: "Tenant",
      label: "Tenant A",
      on: ["a", "c1", "c2"],
      caption:
        "A poison request can exhaust both cells assigned to a customer, here Cells 1 and 2. Another customer with the same pair can lose all service.",
    },
    {
      id: "b",
      group: "Tenant",
      label: "Tenant B",
      on: ["b", "c2", "c3"],
      caption:
        "Tenant B shares only Cell 2, so it can still use the healthy Cell 3 if routing detects the failure and that cell has capacity. A partial overlap can still reduce throughput.",
    },
  ],
};

export default spec;
