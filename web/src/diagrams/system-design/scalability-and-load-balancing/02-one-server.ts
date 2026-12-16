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
  w: 520,
  h: 104,
  groups: [{ id: "one", label: "One server", x: 150, y: 4, w: 220, h: 96 }],
  nodes: [
    { id: "img", x: 4, y: 36, w: 76, h: 44, shape: "pill", lines: ["Image"] },
    { id: "s1", x: 162, y: 30, w: 196, h: 56, lines: ["Server 1", "2,000 QPS"] },
    { id: "res", x: 406, y: 36, w: 80, h: 44, shape: "pill", lines: ["Result"] },
  ],
  edges: [
    { from: "img", to: "s1", d: "M80 58 H160" },
    { from: "s1", to: "res", d: "M358 58 H404" },
  ],
  // Phones: the same three boxes, top to bottom.
  narrow: {
    w: 340,
    h: 242,
    nodes: {
      img: { x: 132, y: 4, w: 76, h: 44 },
      s1: { x: 72, y: 98, w: 196, h: 56 },
      res: { x: 130, y: 192, w: 80, h: 44 },
    },
    groups: [{ id: "one", label: "One server", x: 60, y: 72, w: 220, h: 96 }],
    edges: [{ d: "M170 48 V96" }, { d: "M170 154 V190" }],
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
