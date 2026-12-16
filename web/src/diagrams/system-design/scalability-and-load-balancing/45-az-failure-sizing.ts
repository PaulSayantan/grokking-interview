/**
 * Replaces the three-AZ sizing tree (concepts.md "Sizing for the instant of
 * failure"). Modes contrast normal operation with the moment one AZ fails.
 * Leaf boxes shorten "AZ A handles one-third" to "AZ A / one-third"; the text
 * version keeps the source labels in full.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/45-az-failure-sizing",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Size each AZ for the moment one fails",
  source: { kind: "mermaid", hash: "2a3301001125daac", heading: "Sizing for the instant of failure" },
  w: 690,
  h: 224,
  nodes: [
    { id: "p", x: 245, y: 6, w: 200, h: 44, shape: "pill", lines: ["Peak traffic"] },
    { id: "n", x: 59, y: 82, w: 220, h: 44, lines: ["Normal operation"] },
    { id: "f", x: 411, y: 82, w: 220, h: 44, lines: ["After one AZ fails"] },
    { id: "n1", x: 6, y: 166, w: 94, h: 52, lines: ["AZ A", "one-third"] },
    { id: "n2", x: 122, y: 166, w: 94, h: 52, lines: ["AZ B", "one-third"] },
    { id: "n3", x: 238, y: 166, w: 94, h: 52, lines: ["AZ C", "one-third"] },
    { id: "f1", x: 358, y: 166, w: 94, h: 52, lines: ["AZ A", "one-half"] },
    { id: "f2", x: 474, y: 166, w: 94, h: 52, lines: ["AZ B", "one-half"] },
    { id: "f3", x: 590, y: 166, w: 94, h: 52, tone: "bad", lines: ["AZ C", "unavailable"] },
  ],
  edges: [
    { from: "p", to: "n", fromSide: "l", toSide: "t" },
    { from: "p", to: "f", fromSide: "r", toSide: "t" },
    { from: "n", to: "n1", ff: 0.2 },
    { from: "n", to: "n2" },
    { from: "n", to: "n3", ff: 0.8 },
    { from: "f", to: "f1", ff: 0.2 },
    { from: "f", to: "f2" },
    { from: "f", to: "f3", ff: 0.8, dashed: true },
  ],
  // Phones: the two cases side by side, each zone list hung from one left trunk.
  narrow: {
    w: 340,
    h: 342,
    nodes: {
      p: { x: 70, y: 4, w: 200, h: 44 },
      n: { x: 8, y: 80, w: 151, h: 44 },
      f: { x: 181, y: 80, w: 151, h: 44 },
      n1: { x: 52, y: 148, w: 107, h: 48 },
      n2: { x: 52, y: 218, w: 107, h: 48 },
      n3: { x: 52, y: 288, w: 107, h: 48 },
      f1: { x: 225, y: 148, w: 107, h: 48 },
      f2: { x: 225, y: 218, w: 107, h: 48 },
      f3: { x: 225, y: 288, w: 107, h: 48 },
    },
    edges: [
      { ff: 0.0675 },
      { ff: 0.9325 },
      // One shared trunk per case; the unavailable AZ C keeps its own dashed rail.
      { fromSide: "b", toSide: "l", ff: 0.1192 },
      { fromSide: "b", toSide: "l", ff: 0.1192 },
      { fromSide: "b", toSide: "l", ff: 0.1192 },
      { fromSide: "b", toSide: "l", ff: 0.1192 },
      { fromSide: "b", toSide: "l", ff: 0.1192 },
      { fromSide: "b", toSide: "l", ff: 0.0662 },
    ],
  },
  modes: [
    {
      id: "normal",
      group: "Traffic",
      label: "Normal operation",
      on: ["p", "n", "n1", "n2", "n3"],
      caption:
        "With three equal AZs, each normally handles one-third of peak traffic. Size each AZ for 50% of peak so the survivors have enough capacity from the start.",
    },
    {
      id: "fail",
      group: "Traffic",
      label: "After one AZ fails",
      on: ["p", "f", "f1", "f2", "f3"],
      caption:
        "If one AZ fails, each survivor must take half. With static stability, the survivors serve it with resources already in place instead of waiting for the control plane to start replacements.",
    },
  ],
  text: [
    "Peak traffic → Normal operation: AZ A handles one-third, AZ B handles one-third, AZ C handles one-third",
    "Peak traffic → After one AZ fails: AZ A handles one-half, AZ B handles one-half, AZ C is unavailable",
  ],
};

export default spec;
