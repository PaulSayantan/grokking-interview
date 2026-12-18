/**
 * Replaces the acknowledge-first / commit-first flowchart (concepts.md
 * "Delivery semantics: at-most-once, at-least-once, exactly-once"). Two
 * columns under the arriving job, one per order of work; modes take each
 * order. Captions use the section's opening and the guarantee table's
 * at-most-once and at-least-once rows, plus the at-least-once paragraph; the
 * at-most-once paragraph right after the figure is left to the page (the
 * controller's `ack` sim plays each crash point). Phones: the acknowledge-first
 * column sits under the job; the commit-first column follows, reached through
 * the left gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/05-ack-order",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Acknowledge first or commit first: a crash loses or repeats the job",
  source: {
    kind: "mermaid",
    hash: "0bd562cf377c3f73",
    heading: "Delivery semantics: at-most-once, at-least-once, exactly-once",
  },
  w: 510,
  h: 286,
  nodes: [
    { id: "m", x: 175, y: 6, w: 160, h: 44, shape: "pill", lines: ["Invoice job arrives"] },
    { id: "a", x: 39, y: 88, w: 150, h: 44, lines: ["Acknowledge first"] },
    { id: "b", x: 302, y: 88, w: 186, h: 44, lines: ["Commit the invoice first"] },
    { id: "ac", x: 4, y: 162, w: 220, h: 44, tone: "warn", lines: ["Crash before storing invoice"] },
    { id: "bc", x: 284, y: 162, w: 222, h: 44, tone: "warn", lines: ["Crash before acknowledgment"] },
    { id: "al", x: 49, y: 236, w: 130, h: 44, tone: "bad", lines: ["Job may be lost"] },
    { id: "br", x: 285, y: 236, w: 220, h: 44, tone: "ok", lines: ["Broker can redeliver the job"] },
  ],
  edges: [
    { from: "m", to: "a", d: "M175 28 H114 V86" },
    { from: "m", to: "b", d: "M335 28 H395 V86" },
    { from: "a", to: "ac", d: "M114 132 V160" },
    { from: "ac", to: "al", d: "M114 206 V234" },
    { from: "b", to: "bc", d: "M395 132 V160" },
    { from: "bc", to: "br", d: "M395 206 V234" },
  ],
  narrow: {
    w: 340,
    h: 490,
    nodes: {
      m: { x: 26, y: 6, w: 160, h: 44 },
      a: { x: 56, y: 80, w: 150, h: 44 },
      ac: { x: 56, y: 150, w: 220, h: 44 },
      al: { x: 56, y: 220, w: 130, h: 44 },
      b: { x: 56, y: 300, w: 186, h: 44 },
      bc: { x: 56, y: 370, w: 222, h: 44 },
      br: { x: 56, y: 440, w: 220, h: 44 },
    },
    edges: [
      { d: "M40 50 V102 H54" },
      { d: "M26 28 H12 V322 H54" },
      { d: "M100 124 V148" },
      { d: "M100 194 V218" },
      { d: "M100 344 V368" },
      { d: "M100 414 V438" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Order",
      label: "Both orders",
      on: ["m", "a", "b", "ac", "bc", "al", "br"],
      caption:
        "A worker receives an order and writes an invoice. A crash on either side of that acknowledgment changes what happens next.",
    },
    {
      id: "ack",
      group: "Order",
      label: "Acknowledge first",
      on: ["m", "a", "ac", "al"],
      caption: "This is at-most-once: a crash can skip work after early acknowledgment. It fits loss-tolerant telemetry.",
    },
    {
      id: "commit",
      group: "Order",
      label: "Commit first",
      on: ["m", "b", "bc", "br"],
      caption:
        "This is at-least-once: a worker may commit the result and crash before its acknowledgment reaches the broker. The next worker can repeat the task, so the effect must be duplicate-safe.",
    },
  ],
};

export default spec;
