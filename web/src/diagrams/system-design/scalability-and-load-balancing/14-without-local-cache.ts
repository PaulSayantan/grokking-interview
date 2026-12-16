/**
 * Replaces the "without a local cache" round trip (concepts.md "Why local
 * caches are still useful ?"). Caption from that section's opening paragraphs.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/14-without-local-cache",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Without a local cache, every read goes to the database",
  source: { kind: "mermaid", hash: "d9069d8ffb9f9b0c", heading: "Why local caches are still useful ?" },
  w: 498,
  h: 168,
  nodes: [
    { id: "req", x: 4, y: 12, w: 104, h: 44, shape: "pill", lines: ["Request"] },
    { id: "app", x: 172, y: 8, w: 150, h: 52, lines: ["App Node A"] },
    { id: "res", x: 386, y: 12, w: 108, h: 44, shape: "pill", lines: ["Response"] },
    { id: "db", x: 172, y: 108, w: 150, h: 56, shape: "store", lines: ["Database"] },
  ],
  edges: [
    { from: "req", to: "app" },
    { from: "app", to: "db", ff: 0.35, tf: 0.35 },
    { from: "db", to: "app", ff: 0.65, tf: 0.65 },
    { from: "app", to: "res" },
  ],
  // Phones: the database round trip drops below the app; the response sits beside it.
  narrow: {
    w: 340,
    h: 224,
    nodes: {
      req: { x: 95, y: 6, w: 150, h: 40 },
      app: { x: 70, y: 72, w: 200, h: 52 },
      db: { x: 26, y: 166, w: 130, h: 52 },
      res: { x: 184, y: 166, w: 130, h: 52 },
    },
    edges: [null, { d: "M90 124 V164" }, { d: "M130 166 V126" }, { d: "M249 124 V164" }],
  },
  modes: [
    {
      id: "trip",
      label: "Round trip",
      on: ["req", "app", "db", "res"],
      caption:
        "Suppose every application node frequently needs a user's public profile information. Without a local cache, App Node A fetches it from the database for every request.",
    },
  ],
};

export default spec;
