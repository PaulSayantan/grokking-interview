/**
 * Replaces the scale-out chain (concepts.md "Auto-scaling policies"). The sale
 * numbers are the section's own example; stage captions come from its policy,
 * metric, and startup-time paragraphs.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/38-scale-out-chain",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "New capacity arrives only after a chain of delays",
  source: { kind: "mermaid", hash: "7a58d07b50c26b6a", heading: "Auto-scaling policies" },
  w: 690,
  h: 168,
  nodes: [
    { id: "demand", x: 4, y: 14, w: 210, h: 44, shape: "pill", lines: ["Demand goes up"] },
    { id: "metric", x: 240, y: 8, w: 210, h: 56, lines: ["Metric records the rise"] },
    { id: "policy", x: 476, y: 8, w: 210, h: 56, lines: ["Scaling policy asks", "for more instances"] },
    { id: "boot", x: 4, y: 104, w: 210, h: 56, lines: ["Instances start", "and warm up"] },
    { id: "ready", x: 240, y: 104, w: 210, h: 56, lines: ["Health checks pass"] },
    { id: "traffic", x: 476, y: 104, w: 210, h: 56, tone: "ok", lines: ["Load balancer sends", "traffic to new instances"] },
  ],
  edges: [
    { from: "demand", to: "metric" },
    { from: "metric", to: "policy" },
    // Row one wraps to row two along the channel between them.
    { from: "policy", to: "boot", d: "M581 64 V84 H109 V102" },
    { from: "boot", to: "ready" },
    { from: "ready", to: "traffic" },
  ],
  narrow: "stack",
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "Whole chain",
      on: ["demand", "metric", "policy", "boot", "ready", "traffic"],
      caption:
        "A sale begins at noon and requests jump from 1,000 to 20,000 per second. The fleet needs time to detect the increase, start instances, warm them up, and register them with the load balancer, while the original fleet still serves the traffic.",
    },
    {
      id: "signal",
      group: "Walk",
      label: "Signal",
      on: ["demand", "metric"],
      caption:
        "Choose a metric that tracks the work you need to scale. CPU fits compute-bound services; memory, requests per second, or concurrent connections can be better when those resources limit capacity.",
    },
    {
      id: "policy",
      group: "Walk",
      label: "Policy",
      on: ["demand", "metric", "policy"],
      caption: "The policy specifies the signal, the target or thresholds, and how far and how quickly capacity can change.",
    },
    {
      id: "warm",
      group: "Walk",
      label: "Start and warm",
      on: ["demand", "metric", "policy", "boot"],
      caption:
        "Virtual machines can take roughly 1 to 5 minutes to boot and warm in some environments. Containers can be ready in seconds if the image and application start quickly.",
    },
    {
      id: "serve",
      group: "Walk",
      label: "Serve",
      on: ["demand", "metric", "policy", "boot", "ready", "traffic"],
      caption:
        "Only after health checks pass does the load balancer send traffic to the new instances. Measure the time from the scaling decision to the first useful work in your own deployment.",
    },
  ],
};

export default spec;
