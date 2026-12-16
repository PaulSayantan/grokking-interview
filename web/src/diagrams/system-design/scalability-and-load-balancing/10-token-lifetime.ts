/**
 * Replaces the token-lifetime strip (concepts.md "The JWT problem:
 * Revocation", "Approach 1: Short-lived access tokens"). The 5–15 minute
 * lifetime is the section's own "perhaps" example.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/10-token-lifetime",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A short-lived access token: issued, valid, expired",
  source: { kind: "mermaid", hash: "d6b6cbda903035a6", heading: "The JWT problem: Revocation" },
  w: 620,
  h: 76,
  nodes: [
    { id: "i", x: 4, y: 16, w: 150, h: 44, shape: "pill", lines: ["Token issued"] },
    { id: "v", x: 200, y: 10, w: 200, h: 56, tone: "ok", lines: ["Token is valid", "perhaps 5–15 minutes"] },
    { id: "e", x: 446, y: 16, w: 170, h: 44, tone: "bad", lines: ["Token expires"] },
  ],
  edges: [
    { from: "i", to: "v" },
    { from: "v", to: "e" },
  ],
  // Phones: the three stages as one column.
  narrow: "stack",
  modes: [
    {
      id: "life",
      label: "Lifetime",
      on: ["i", "v", "e"],
      caption:
        "Instead of a token valid for 24 hours, issue one valid for perhaps 5–15 minutes, so a stolen token's useful lifetime is shorter. It still stays valid until expiry unless the server checks additional state.",
    },
  ],
};

export default spec;
