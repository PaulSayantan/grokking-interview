/**
 * Replaces the retry / dead-letter flowchart (concepts.md "Dead-letter queues,
 * retries and poison messages"). The decision's Success exits right, the
 * transient retry drops to the backoff step and loops back through the left
 * gutter, and the permanent branch runs to the dead-letter chain on the right.
 * One mode per outcome. Captions use the poison-message and backoff paragraphs
 * before the figure and the at-least-once lines of "Delivery semantics"; the
 * DLQ / redrive paragraph right after the figure is left to the page.
 * Phones: Success sits under the decision, offset right; the permanent branch
 * takes the right gutter down to the dead-letter chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/10-retry-or-dlq",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Retry what can recover; dead-letter what cannot",
  source: { kind: "mermaid", hash: "3cb0d5a95928de6b", heading: "Dead-letter queues, retries and poison messages" },
  w: 596,
  h: 378,
  nodes: [
    { id: "m", x: 26, y: 6, w: 150, h: 44, lines: ["Process a delivery"] },
    { id: "r", x: 26, y: 74, w: 150, h: 52, shape: "decision", lines: ["What happened?"] },
    { id: "a", x: 246, y: 78, w: 226, h: 44, tone: "ok", lines: ["Commit result and acknowledge"] },
    { id: "w", x: 26, y: 196, w: 214, h: 44, tone: "warn", lines: ["Wait with backoff and jitter"] },
    { id: "d", x: 350, y: 196, w: 240, h: 44, tone: "bad", lines: ["Send to dead-letter destination"] },
    { id: "i", x: 361, y: 262, w: 218, h: 44, lines: ["Alert and inspect the failure"] },
    { id: "f", x: 350, y: 328, w: 240, h: 44, lines: ["Fix the cause and redrive safely"] },
  ],
  edges: [
    { from: "m", to: "r", d: "M101 50 V72" },
    { from: "r", to: "a", label: "Success", d: "M176 100 H244", lx: 210, ly: 94 },
    { from: "r", to: "w", label: "Transient and budget remains", d: "M60 126 V194", lx: 67, ly: 178, lanchor: "start" },
    { from: "w", to: "m", d: "M26 218 H12 V28 H24" },
    { from: "r", to: "d", label: "Permanent or retry limit reached", d: "M150 126 V146 H470 V194", lx: 310, ly: 140 },
    { from: "d", to: "i", d: "M470 240 V260" },
    { from: "i", to: "f", d: "M470 306 V326" },
  ],
  narrow: {
    w: 340,
    h: 504,
    nodes: {
      m: { x: 26, y: 6, w: 150, h: 44 },
      r: { x: 26, y: 72, w: 150, h: 52 },
      a: { x: 88, y: 150, w: 226, h: 44 },
      w: { x: 26, y: 236, w: 214, h: 44 },
      d: { x: 74, y: 322, w: 240, h: 44 },
      i: { x: 85, y: 388, w: 218, h: 44 },
      f: { x: 74, y: 454, w: 240, h: 44 },
    },
    edges: [
      { d: "M101 50 V70" },
      { d: "M176 111 H201 V148", lx: 208, ly: 136, lanchor: "start" },
      { d: "M50 124 V234", lx: 57, ly: 220, lanchor: "start" },
      { d: "M26 258 H12 V28 H24" },
      { d: "M176 88 H330 V344 H316", lx: 326, ly: 216, lrot: true },
      { d: "M194 366 V386" },
      { d: "M194 432 V452" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Outcome",
      label: "Every outcome",
      on: ["m", "r", "a", "w", "d", "i", "f"],
      caption:
        "Retry errors that can recover. A validation error can go straight to inspection, while a timeout or temporary throttle can be tried again within an attempt and time budget.",
    },
    {
      id: "ok",
      group: "Outcome",
      label: "Success",
      on: ["m", "r", "a"],
      caption:
        "On success, the worker commits the result and acknowledges the delivery. A worker that crashes between the two leaves the delivery unacknowledged, so the next worker can repeat the task.",
    },
    {
      id: "retry",
      group: "Outcome",
      label: "Transient",
      on: ["m", "r", "w"],
      caption:
        "For sustained failures, a schedule such as 1, 2, and 4 seconds adds seven seconds of waiting before the fourth attempt. Exponential backoff increases each delay, and jitter spreads attempts so workers do not all wake at the same instant.",
    },
    {
      id: "dlq",
      group: "Outcome",
      label: "Permanent",
      on: ["m", "r", "d", "i", "f"],
      caption:
        "An order event missing a required customer ID fails validation on every attempt. Kept at the front of an ordered partition, such a poison message makes the next records wait: head-of-line blocking.",
    },
  ],
};

export default spec;
