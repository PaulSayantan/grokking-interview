/**
 * Replaces the denylist decision (concepts.md "The JWT problem: Revocation",
 * "Approach 3: Token denylist"). Each mode follows one answer to the question.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/12-denylist-check",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A denylist check can reject a token before it expires",
  source: { kind: "mermaid", hash: "6902b3804077adbc", heading: "The JWT problem: Revocation" },
  w: 520,
  h: 316,
  nodes: [
    { id: "r", x: 110, y: 4, w: 300, h: 52, shape: "pill", lines: ["Incoming request", "with JWT"] },
    { id: "v", x: 110, y: 82, w: 300, h: 52, lines: ["Verify JWT", "signature and expiry"] },
    { id: "d", x: 110, y: 160, w: 300, h: 52, shape: "decision", lines: ["Token ID in denylist?"] },
    { id: "x", x: 55, y: 262, w: 180, h: 48, tone: "bad", lines: ["Reject request"] },
    { id: "p", x: 285, y: 262, w: 180, h: 48, tone: "ok", lines: ["Continue authorization"] },
  ],
  edges: [
    { from: "r", to: "v" },
    { from: "v", to: "d" },
    { from: "d", to: "x", label: "Yes", d: "M145 212 V260", lx: 153, ly: 240, lanchor: "start" },
    { from: "d", to: "p", label: "No", d: "M375 212 V260", lx: 383, ly: 240, lanchor: "start" },
  ],
  // Phones: the same shape, narrower; the two answers sit side by side.
  narrow: {
    w: 340,
    h: 316,
    nodes: {
      r: { x: 26, y: 4, w: 288, h: 52 },
      v: { x: 26, y: 82, w: 288, h: 52 },
      d: { x: 26, y: 160, w: 288, h: 52 },
      x: { x: 4, y: 262, w: 130, h: 48 },
      p: { x: 156, y: 262, w: 180, h: 48 },
    },
    edges: [null, null, { d: "M69 212 V260", lx: 77, ly: 240, lanchor: "start" }, { d: "M246 212 V260", lx: 254, ly: 240, lanchor: "start" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Token",
      label: "Every request",
      on: ["r", "v", "d", "x", "p"],
      caption:
        "On every request, verify the JWT signature and expiration, then check whether its token ID is on the denylist. This restores the ability to revoke selected tokens before their expiration.",
    },
    {
      id: "yes",
      group: "Token",
      label: "Listed",
      on: ["r", "v", "d", "x"],
      caption:
        "When a token is stolen or its user logs out, the server adds the token's unique identifier to the denylist. A listed token is rejected even though its signature and expiry still check out.",
    },
    {
      id: "no",
      group: "Token",
      label: "Not listed",
      on: ["r", "v", "d", "p"],
      caption:
        "A token that is not listed continues to authorization. The trade-off: the check needs a shared lookup, such as Redis, which restores some shared server state.",
    },
  ],
};

export default spec;
