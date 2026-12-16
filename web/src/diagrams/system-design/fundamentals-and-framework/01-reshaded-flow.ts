/**
 * Replaces the RESHADED flowchart (concepts.md "Detailed interview timing and
 * RESHADED"). Captions are taken from that section's prose.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "fundamentals-and-framework/01-reshaded-flow",
  topic: "fundamentals-and-framework",
  family: "flow",
  title: "The interview track: requirements to deep dives",
  source: { kind: "mermaid", hash: "d5ea34e024a03d30", heading: "Detailed interview timing and RESHADED" },
  w: 688,
  h: 222,
  nodes: [
    { id: "req", x: 4, y: 10, w: 206, h: 66, eyebrow: "1 · R", lines: ["Requirements", "features, targets, scope"] },
    { id: "est", x: 241, y: 10, w: 206, h: 66, eyebrow: "2 · E", lines: ["Estimation", "QPS, storage, network"] },
    { id: "api", x: 478, y: 10, w: 206, h: 66, eyebrow: "3 · S + A", lines: ["Entities and API", "entities and endpoints"] },
    { id: "hld", x: 120, y: 146, w: 206, h: 66, eyebrow: "4 · H", lines: ["High-level design", "clients to data stores"] },
    {
      id: "deep",
      x: 360,
      y: 146,
      w: 324,
      h: 66,
      eyebrow: "5 · D · E · D",
      lines: ["Deep dives, scale, and trade-offs", "mechanism, evaluation, deep dive"],
    },
  ],
  edges: [
    { from: "req", to: "est", d: "M210 43 H239" },
    { from: "est", to: "api", d: "M447 43 H476" },
    { from: "api", to: "hld", d: "M581 76 V111 H223 V144" },
    { from: "hld", to: "deep", d: "M326 179 H358" },
  ],
  // Phones: the five stages as one column, read top to bottom.
  narrow: {
    w: 340,
    h: 434,
    nodes: {
      req: { x: 10, y: 4, w: 320, h: 66 },
      est: { x: 10, y: 94, w: 320, h: 66 },
      api: { x: 10, y: 184, w: 320, h: 66 },
      hld: { x: 10, y: 274, w: 320, h: 66 },
      deep: { x: 10, y: 364, w: 320, h: 66 },
    },
    edges: [{ d: "M170 70 V92" }, { d: "M170 160 V182" }, { d: "M170 250 V272" }, { d: "M170 340 V362" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "Whole track",
      on: ["req", "est", "api", "hld", "deep"],
      caption:
        "A 45- to 60-minute interview needs a structured track. Lack of structure is the #1 failure mode, because it leaves no time for the hard trade-offs.",
    },
    {
      id: "req",
      group: "Walk",
      label: "1 Requirements",
      on: ["req"],
      caption:
        "Requirements fix the features, operating targets, and scope. The first 5 to 10 minutes should settle them; adjust that split when the prompt needs more discovery.",
    },
    {
      id: "est",
      group: "Walk",
      label: "2 Estimation",
      on: ["req", "est"],
      caption: "Estimation converts those targets into QPS, storage, network, and memory.",
    },
    {
      id: "api",
      group: "Walk",
      label: "3 Entities + API",
      on: ["req", "est", "api"],
      caption:
        "Name the core entities and their relationships, then fix the endpoints, request and response shapes, and pagination.",
    },
    {
      id: "hld",
      group: "Walk",
      label: "4 High-level",
      on: ["req", "est", "api", "hld"],
      caption: "Place the clients, load balancers, services, databases, caches, and queues.",
    },
    {
      id: "deep",
      group: "Walk",
      label: "5 Deep dives",
      on: ["req", "est", "api", "hld", "deep"],
      caption:
        "Explain the hard mechanism (sharding, fan-out, or deduplication), test the design against its targets for bottlenecks and single points of failure, then deep-dive the component that makes this problem different.",
    },
    {
      id: "mid",
      group: "Level",
      label: "Mid-level stop",
      on: ["req", "est", "api", "hld"],
      caption: "A mid-level answer may stop after producing a sound high-level design.",
    },
    {
      id: "senior",
      group: "Level",
      label: "Senior back half",
      on: ["deep"],
      caption: "A senior or staff answer uses the back half to trace hard paths, quantify trade-offs, and lead the discussion.",
    },
  ],
  text: [
    "1. Requirements: fix the features, operating targets, and scope (the first 5 to 10 minutes).",
    "2. Estimation: convert the targets into QPS, storage, network, and memory.",
    "3. Entities and API: the core entities and relationships; endpoints, request and response shapes, pagination.",
    "4. High-level design: clients, load balancers, services, databases, caches, and queues.",
    "5. Deep dives, scale, and trade-offs: the hard mechanism, evaluation against the targets, and the problem's distinctive deep dive.",
    "A mid-level answer may stop after step 4; a senior or staff answer uses the back half to trace hard paths and quantify trade-offs.",
  ],
};

export default spec;
