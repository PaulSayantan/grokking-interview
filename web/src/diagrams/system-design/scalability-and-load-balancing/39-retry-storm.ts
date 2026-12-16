/**
 * Replaces the overload feedback loop (concepts.md "Backpressure and load
 * shedding"). The 2,000 / 6,000 RPS and 90-second figures are the section's
 * own flash-sale example. The retry back edge loops through the right-hand
 * side (wide) or the left gutter (phones).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/39-retry-storm",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Retries feed the queue that made clients time out",
  source: { kind: "mermaid", hash: "ea3fe5791252f06d", heading: "Backpressure and load shedding" },
  w: 690,
  h: 332,
  nodes: [
    { id: "a", x: 110, y: 8, w: 240, h: 56, tone: "warn", lines: ["Arrivals exceed", "service capacity"] },
    { id: "q", x: 110, y: 92, w: 240, h: 48, lines: ["Queue and wait times grow"] },
    { id: "t", x: 110, y: 180, w: 240, h: 48, tone: "bad", lines: ["Clients time out"] },
    { id: "r", x: 450, y: 180, w: 200, h: 48, tone: "warn", lines: ["Some clients retry"] },
    { id: "w", x: 110, y: 268, w: 240, h: 56, tone: "bad", lines: ["Servers may finish requests", "clients have abandoned"] },
  ],
  edges: [
    { from: "a", to: "q" },
    { from: "q", to: "t" },
    { from: "t", to: "r" },
    // The loop: up from Retry and back into the queue's right side.
    { from: "r", to: "q", label: "Retries add more arrivals", fromSide: "t", toSide: "r" },
    { from: "t", to: "w" },
  ],
  // Phones: one column; the retry loop runs up the left gutter, the wasted-work
  // branch down the right.
  narrow: {
    w: 340,
    h: 416,
    nodes: {
      a: { x: 26, y: 6, w: 288, h: 56 },
      q: { x: 26, y: 88, w: 288, h: 48 },
      t: { x: 26, y: 176, w: 288, h: 48 },
      r: { x: 26, y: 264, w: 288, h: 48 },
      w: { x: 26, y: 352, w: 288, h: 56 },
    },
    edges: [null, null, null, { fromSide: "l", toSide: "l" }, { fromSide: "r", toSide: "r" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "All",
      on: ["a", "q", "t", "r", "w"],
      caption:
        "While arrivals exceed completions, the queue keeps growing. The servers can be busy while users receive almost no useful responses.",
    },
    {
      id: "queue",
      group: "Walk",
      label: "Queue grows",
      on: ["a", "q"],
      caption:
        "The fleet safely serves 2,000 RPS when a flash sale brings 6,000. If it accepts everything, arrivals add 4,000 requests per second to the queue: 360,000 extra requests after 90 seconds if none are rejected or abandoned.",
    },
    {
      id: "retry",
      group: "Walk",
      label: "Retry loop",
      on: ["q", "t", "r"],
      edges: [1, 2, 3],
      caption: "As queue and wait times grow, clients time out and some retry. Retries add more arrivals to the same queue.",
    },
    {
      id: "waste",
      group: "Walk",
      label: "Wasted work",
      on: ["t", "w"],
      caption:
        "Servers may finish requests clients have abandoned: they can be busy while users receive almost no useful responses. The rate of useful completions is called goodput.",
    },
  ],
};

export default spec;
