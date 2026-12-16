/**
 * Replaces the L4 / L7 decision-boundary flowchart (concepts.md "The decision
 * boundary: connection or request"). Each branch of the L4 decision is a mode;
 * captions come from that section, including its 100-request HTTP/1.1 example.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/18-l4-l7-decision",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "L4 places a flow; L7 routes a request",
  source: { kind: "mermaid", hash: "55b2858e1054971e", heading: "The decision boundary: connection or request" },
  w: 690,
  h: 274,
  nodes: [
    { id: "client", x: 4, y: 16, w: 80, h: 48, shape: "pill", lines: ["Client"] },
    { id: "vip", x: 106, y: 10, w: 134, h: 60, lines: ["api.example.com", "virtual endpoint"] },
    { id: "l4", x: 262, y: 10, w: 156, h: 60, shape: "decision", lines: ["L4 decision", "IP, port, protocol"] },
    { id: "t", x: 560, y: 10, w: 126, h: 60, lines: ["One backend", "for the flow"] },
    { id: "l7", x: 262, y: 150, w: 156, h: 60, shape: "decision", lines: ["L7 decision", "host, path, headers"] },
    { id: "pay", x: 560, y: 92, w: 126, h: 44, lines: ["Checkout fleet"] },
    { id: "img", x: 560, y: 158, w: 126, h: 44, lines: ["Image fleet"] },
    { id: "can", x: 560, y: 224, w: 126, h: 44, lines: ["Canary fleet"] },
  ],
  edges: [
    { from: "client", to: "vip" },
    { from: "vip", to: "l4" },
    { from: "l4", to: "t", label: "TCP or UDP flow" },
    { from: "l4", to: "l7", label: "Forward to HTTP proxy tier", lx: 333, ly: 113, lanchor: "end" },
    { from: "l7", to: "pay", label: "/checkout", d: "M418 165 H452 V114 H558", lx: 505, ly: 108 },
    { from: "l7", to: "img", label: "/images" },
    { from: "l7", to: "can", label: "canary header", d: "M418 195 H452 V246 H558", lx: 505, ly: 240 },
  ],
  // Phones: one column; the L7 hand-off takes the right gutter and the fleets hang off a left rail.
  narrow: {
    w: 340,
    h: 616,
    nodes: {
      client: { x: 95, y: 6, w: 150, h: 40 },
      vip: { x: 26, y: 70, w: 288, h: 52 },
      l4: { x: 26, y: 146, w: 288, h: 56 },
      t: { x: 26, y: 244, w: 288, h: 52 },
      l7: { x: 26, y: 338, w: 288, h: 56 },
      pay: { x: 160, y: 434, w: 154, h: 44 },
      img: { x: 160, y: 500, w: 154, h: 44 },
      can: { x: 160, y: 566, w: 154, h: 44 },
    },
    edges: [
      null,
      null,
      null,
      { fromSide: "r", toSide: "r" },
      { d: "M50 394 V456 H158", lx: 104, ly: 450 },
      { d: "M50 394 V522 H158", lx: 104, ly: 516 },
      { d: "M50 394 V588 H158", lx: 104, ly: 582 },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Decision",
      label: "Both decisions",
      on: ["client", "vip", "l4", "t", "l7", "pay", "img", "can"],
      caption:
        "Clients reach one virtual endpoint, api.example.com. An L4 decision places a connection or flow; an L7 decision can route each request or stream.",
    },
    {
      id: "l4",
      group: "Decision",
      label: "L4: per flow",
      on: ["client", "vip", "l4", "t"],
      caption:
        "An L4 balancer inspects IP addresses, ports and the transport protocol, and normally chooses one backend for the flow. If one HTTP/1.1 connection carries 100 requests, it usually sends all 100 to the same backend.",
    },
    {
      id: "l7",
      group: "Decision",
      label: "L7: per request",
      on: ["client", "vip", "l4", "l7", "pay", "img", "can"],
      caption:
        "An L7 balancer understands HTTP, so it can read the host, path or headers and choose a backend for each request or stream. Requests that share one connection may be routed separately.",
    },
  ],
};

export default spec;
