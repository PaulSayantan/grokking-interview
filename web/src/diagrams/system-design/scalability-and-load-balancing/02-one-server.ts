/**
 * Replaces the "One server" card (concepts.md "First, understand linear vs.
 * sublinear scaling"). The image in / result out comes from the section's
 * opening: each server receives an image, processes it, and returns the result.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/02-one-server",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "One server handles 2,000 QPS",
  source: { kind: "mermaid", hash: "a0201097651e7e46", heading: "First, understand linear vs. sublinear scaling" },
  // No group: the source's "One server" subgraph holds only Server 1, and the title says it.
  w: 486,
  h: 64,
  nodes: [
    { id: "img", x: 4, y: 10, w: 92, h: 44, shape: "pill", lines: ["Image"] },
    { id: "s1", x: 168, y: 4, w: 150, h: 56, lines: ["Server 1", "2,000 QPS"] },
    { id: "res", x: 390, y: 10, w: 92, h: 44, shape: "pill", lines: ["Result"] },
  ],
  edges: [
    { from: "img", to: "s1", d: "M96 32 H166" },
    { from: "s1", to: "res", d: "M318 32 H388" },
  ],
  // Phones: the same three boxes, top to bottom.
  narrow: {
    w: 340,
    h: 224,
    nodes: {
      img: { x: 124, y: 4, w: 92, h: 44 },
      s1: { x: 95, y: 84, w: 150, h: 56 },
      res: { x: 124, y: 176, w: 92, h: 44 },
    },
    edges: [{ d: "M170 48 V82" }, { d: "M170 140 V174" }],
  },
  modes: [
    {
      id: "one",
      label: "One server",
      on: ["img", "s1", "res"],
      caption:
        "Each server receives an image, processes it, and returns the result. Initially there is one server, and it handles 2,000 queries per second (QPS).",
    },
  ],
};

export default spec;
