/**
 * Replaces the work-queue flowchart (concepts.md "Queue vs pub-sub vs
 * log-based streaming", the work-queue paragraph). The producer feeds the
 * queue from above; the queue hands Worker A and Worker B different subsets,
 * and Worker A's acknowledgment runs back on its own line under the delivery
 * line. Modes: delivery, then acknowledgment. The figure draws two workers as
 * the source does; the four-worker, about-250-each arithmetic is quoted with
 * its own numbers. Phones: one column; the queue reaches Worker B through the
 * left gutter, and the acknowledgment runs up beside the delivery line.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/02-work-queue",
  topic: "message-queues-and-async",
  family: "flow",
  title: "A work queue gives each job to one worker at a time",
  source: { kind: "mermaid", hash: "e1241193f5cdbd1a", heading: "Queue vs pub-sub vs log-based streaming" },
  w: 662,
  h: 226,
  nodes: [
    { id: "p", x: 4, y: 6, w: 250, h: 44, shape: "pill", lines: ["Image service submits 1,000 jobs"] },
    { id: "q", x: 77, y: 84, w: 104, h: 56, shape: "store", lines: ["Work queue"] },
    { id: "a", x: 390, y: 90, w: 200, h: 44, lines: ["Worker A handles a subset"] },
    { id: "b", x: 390, y: 176, w: 268, h: 44, lines: ["Worker B handles a different subset"] },
  ],
  edges: [
    { from: "p", to: "q", d: "M129 50 V82" },
    { from: "q", to: "a", d: "M181 100 H388" },
    { from: "q", to: "b", d: "M129 140 V198 H388" },
    { from: "a", to: "q", label: "Acknowledges its finished job", d: "M390 124 H183", lx: 286, ly: 140 },
  ],
  narrow: {
    w: 340,
    h: 320,
    nodes: {
      p: { x: 26, y: 6, w: 250, h: 44 },
      q: { x: 26, y: 80, w: 104, h: 56 },
      a: { x: 26, y: 196, w: 200, h: 44 },
      b: { x: 26, y: 270, w: 268, h: 44 },
    },
    edges: [
      { d: "M78 50 V78" },
      { d: "M56 136 V194" },
      { d: "M26 108 H12 V292 H24" },
      { d: "M116 196 V138", lx: 123, ly: 171, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Show",
      label: "Whole queue",
      on: ["p", "q", "a", "b"],
      caption:
        "An image service has 1,000 resize jobs, and a job should go to one worker at a time. A work queue, or point-to-point queue, distributes messages among competing workers.",
    },
    {
      id: "deliver",
      group: "Show",
      label: "Distribute",
      on: ["p", "q", "a", "b"],
      edges: [0, 1, 2],
      caption:
        "Each job goes to one worker at a time, so Worker A and Worker B handle different subsets. If four interchangeable workers share the work evenly, each gets about 250 jobs.",
    },
    {
      id: "ack",
      group: "Show",
      label: "Acknowledge",
      on: ["q", "a"],
      edges: [3],
      caption:
        "Acknowledging or deleting a job tells the queue that it can remove it from active work. A crash or a lost acknowledgment can lead to redelivery, so the resize effect still needs to be safe to repeat.",
    },
  ],
};

export default spec;
