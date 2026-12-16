/**
 * Replaces the "after stateless design" flowchart (concepts.md "How all of
 * this connects with load balancing ?"). Each mode is one choice the balancer
 * is now free to make; captions follow that section's "After introducing
 * stateless design" list. The nodes are "App A/B/C", as the section's prose
 * names them, so three fit side by side on a phone.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/17-any-healthy-node",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "After stateless design, any healthy node can serve",
  source: { kind: "mermaid", hash: "2e83124d1a681803", heading: "How all of this connects with load balancing ?" },
  w: 690,
  h: 394,
  nodes: [
    { id: "user", x: 275, y: 6, w: 140, h: 44, shape: "pill", lines: ["User"] },
    { id: "lb", x: 245, y: 84, w: 200, h: 52, lines: ["Load Balancer"] },
    { id: "a", x: 30, y: 180, w: 180, h: 52, lines: ["App A"] },
    { id: "b", x: 255, y: 180, w: 180, h: 52, lines: ["App B"] },
    { id: "c", x: 480, y: 180, w: 180, h: 52, lines: ["App C"] },
    { id: "s", x: 150, y: 290, w: 180, h: 56, shape: "store", lines: ["Shared state"] },
    { id: "r", x: 360, y: 290, w: 180, h: 56, shape: "pill", lines: ["Response"] },
  ],
  // Three nodes each reaching two shared targets cannot be drawn without one crossing;
  // the two outer links run under the targets and cross once.
  edges: [
    { from: "user", to: "lb" },
    { from: "lb", to: "a", fromSide: "l", toSide: "t" },
    { from: "lb", to: "b" },
    { from: "lb", to: "c", fromSide: "r", toSide: "t" },
    { from: "a", to: "s", d: "M180 232 V288" },
    { from: "b", to: "s", d: "M300 232 V288" },
    { from: "c", to: "s", d: "M615 232 V384 H240 V348" },
    { from: "a", to: "r", d: "M75 232 V372 H450 V348" },
    { from: "b", to: "r", d: "M390 232 V288" },
    { from: "c", to: "r", d: "M510 232 V288" },
  ],
  narrow: {
    w: 340,
    h: 358,
    nodes: {
      user: { x: 105, y: 6, w: 130, h: 40 },
      lb: { x: 95, y: 70, w: 150, h: 48 },
      a: { x: 26, y: 160, w: 80, h: 48 },
      b: { x: 130, y: 160, w: 80, h: 48 },
      c: { x: 234, y: 160, w: 80, h: 48 },
      s: { x: 36, y: 260, w: 120, h: 52 },
      r: { x: 184, y: 260, w: 120, h: 52 },
    },
    edges: [
      null,
      { d: "M95 94 H66 V158" },
      null,
      { d: "M245 94 H274 V158" },
      { d: "M86 208 V258" },
      { d: "M142 208 V258" },
      { d: "M314 184 H328 V350 H96 V314" },
      { d: "M26 184 H12 V338 H244 V314" },
      { d: "M198 208 V258" },
      { d: "M254 208 V258" },
    ],
  },
  initial: "any",
  modes: [
    {
      id: "any",
      group: "Balancer picks",
      label: "Any node",
      on: ["user", "lb", "a", "b", "c", "s", "r"],
      caption:
        "After stateless design, the load balancer has freedom to choose any healthy node. State hasn't been eliminated; it has moved somewhere every node can reach.",
    },
    {
      id: "a",
      group: "Balancer picks",
      label: "App A",
      on: ["user", "lb", "a", "s", "r"],
      caption: "Send the request to App A: A uses the shared state and returns the response.",
    },
    {
      id: "b",
      group: "Balancer picks",
      label: "App B",
      on: ["user", "lb", "b", "s", "r"],
      caption: "Send it to App B instead: sessions are shared or verified through a token, so B can serve the same user.",
    },
    {
      id: "c",
      group: "Balancer picks",
      label: "App C",
      on: ["user", "lb", "c", "s", "r"],
      caption: "Send it to App C: any healthy node can serve the request.",
    },
  ],
};

export default spec;
