/**
 * Replaces the four-stage failover chain (concepts.md "Failover has four
 * separate delays"). Stage captions quote the section's numbered list; the
 * Scope modes quote its one-backend and regional-DNS paragraphs.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/30-failover-delays",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Failover passes through four separate delays",
  source: { kind: "mermaid", hash: "415e529e7f3435dd", heading: "Failover has four separate delays" },
  w: 690,
  h: 92,
  nodes: [
    { id: "f", x: 4, y: 18, w: 72, h: 56, shape: "pill", tone: "bad", lines: ["Failure", "begins"] },
    { id: "d", x: 104, y: 8, w: 98, h: 76, eyebrow: "Stage 1", lines: ["Detect", "probes or", "real errors"] },
    { id: "c", x: 230, y: 8, w: 108, h: 76, eyebrow: "Stage 2", lines: ["Decide", "remove target"] },
    { id: "p", x: 366, y: 8, w: 116, h: 76, eyebrow: "Stage 3", lines: ["Propagate", "update routers", "or DNS"] },
    {
      id: "r",
      x: 510,
      y: 8,
      w: 170,
      h: 76,
      eyebrow: "Stage 4",
      tone: "ok",
      lines: ["Recover", "new connection reaches", "healthy target"],
    },
  ],
  edges: [
    { from: "f", to: "d" },
    { from: "d", to: "c" },
    { from: "c", to: "p" },
    { from: "p", to: "r" },
  ],
  narrow: "stack",
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "All four",
      on: ["f", "d", "c", "p", "r"],
      caption:
        "Removing one backend from one load balancer is local failover; moving users away from a region is a wider control-plane operation. Both pass through the same four stages.",
    },
    {
      id: "detect",
      group: "Walk",
      label: "Detect",
      on: ["f", "d"],
      caption: "Detect: gather enough failures, from probes or real errors, to trust the signal.",
    },
    {
      id: "decide",
      group: "Walk",
      label: "Decide",
      on: ["f", "d", "c"],
      caption: "Decide: mark the target or region ineligible.",
    },
    {
      id: "propagate",
      group: "Walk",
      label: "Propagate",
      on: ["f", "d", "c", "p"],
      caption: "Propagate: distribute the new routing state to routers or DNS.",
    },
    {
      id: "recover",
      group: "Walk",
      label: "Recover",
      on: ["f", "d", "c", "p", "r"],
      caption: "Recover: let clients reconnect or resolve a new destination, so a new connection reaches a healthy target.",
    },
    {
      id: "backend",
      group: "Scope",
      label: "One backend",
      on: ["p", "r"],
      caption:
        "For one backend, propagation can be an in-memory pool update, and new requests can move quickly. An existing TCP connection can stay pinned until it closes or resets.",
    },
    {
      id: "region",
      group: "Scope",
      label: "Whole region",
      on: ["p", "r"],
      caption:
        "For regional DNS failover, resolvers, runtimes, and clients can continue to use cached addresses. A 60-second time-to-live does not guarantee that all users move in 60 seconds.",
    },
  ],
};

export default spec;
