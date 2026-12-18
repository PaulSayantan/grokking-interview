/**
 * Replaces the partition-cursor commit flowchart (concepts.md "The log versus
 * queue distinction at depth"). The safe commit runs straight down one
 * column; the dashed unsafe advance branches right. Modes: each path. Captions
 * use the paragraph before the figure and the "Selective acknowledgment" and
 * "Failed work" rows of the section's table; the resume-position paragraph
 * right after the figure is left to the page. The partition is the log the
 * figure is about, so it is the store. Long labels are a title plus their own
 * detail; the text version keeps the source wording. Phones: the unsafe
 * outcome sits under the cursor state, offset right, while the safe rail runs
 * down the left.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/17-cursor-commit",
  topic: "message-queues-and-async",
  family: "flow",
  title: "A partition cursor can commit only the contiguous finished range",
  source: { kind: "mermaid", hash: "ce6086eb0b7b2d82", heading: "The log versus queue distinction at depth" },
  w: 502,
  h: 350,
  nodes: [
    { id: "p", x: 4, y: 6, w: 290, h: 48, shape: "store", lines: ["Partition records at offsets 2, 3 and 4"] },
    { id: "r", x: 63, y: 80, w: 172, h: 56, lines: ["Offset 3 still pending", "offsets 2 and 4 done"] },
    { id: "c", x: 65, y: 162, w: 168, h: 44, tone: "ok", lines: ["Commit next offset 3"] },
    { id: "x", x: 18, y: 232, w: 262, h: 44, lines: ["If the worker crashes, resume at 3"] },
    { id: "y", x: 27, y: 302, w: 244, h: 44, tone: "warn", lines: ["Offset 4 may be processed again"] },
    { id: "s", x: 320, y: 156, w: 178, h: 56, tone: "bad", lines: ["Commit next offset 5", "risks skipping offset 3"] },
  ],
  edges: [
    { from: "p", to: "r", d: "M149 54 V78" },
    { from: "r", to: "c", d: "M149 136 V160" },
    { from: "c", to: "x", d: "M149 206 V230" },
    { from: "x", to: "y", d: "M149 276 V300" },
    { from: "r", to: "s", label: "Unsafe advance", dashed: true, d: "M235 108 H409 V154", lx: 322, ly: 102 },
  ],
  narrow: {
    w: 340,
    h: 448,
    nodes: {
      p: { x: 26, y: 6, w: 288, h: 48 },
      r: { x: 26, y: 80, w: 172, h: 56 },
      s: { x: 136, y: 176, w: 178, h: 56 },
      c: { x: 26, y: 258, w: 168, h: 44 },
      x: { x: 26, y: 328, w: 262, h: 44 },
      y: { x: 26, y: 398, w: 244, h: 44 },
    },
    edges: [
      { d: "M60 54 V78" },
      { d: "M60 136 V256" },
      { d: "M60 302 V326" },
      { d: "M60 372 V396" },
      { d: "M170 136 V174", lx: 177, ly: 160, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Commit",
      label: "Both",
      on: ["p", "r", "c", "x", "y", "s"],
      caption:
        "A worker finishes offset 4 before offset 3. An SQS or RabbitMQ worker can usually acknowledge the equivalent independent message on its own, but a classic Kafka group cannot record offset 4 as durably complete while offset 3 stays pending with the same partition cursor.",
    },
    {
      id: "safe",
      group: "Commit",
      label: "Commit 3",
      on: ["p", "r", "c", "x", "y"],
      caption:
        "The worker commits only the contiguous finished range, so the next offset is 3. If it crashes, it resumes at 3, and offset 4 may be processed again.",
    },
    {
      id: "unsafe",
      group: "Commit",
      label: "Unsafe advance",
      on: ["p", "r", "s"],
      caption:
        "Committing next offset 5 advances the cursor past offset 3 while it is still pending, which risks skipping it. In a classic partition, failed work is retried at the current position, or published elsewhere before advancing.",
    },
  ],
  text: [
    "Partition records at offsets 2, 3 and 4 → Offset 2 done, offset 3 pending, offset 4 done",
    "Offset 2 done, offset 3 pending, offset 4 done → Commit next offset 3",
    "Commit next offset 3 → If the worker crashes, resume at 3",
    "If the worker crashes, resume at 3 → Offset 4 may be processed again",
    "Offset 2 done, offset 3 pending, offset 4 done → Commit next offset 5 and risk skipping offset 3 (Unsafe advance)",
  ],
};

export default spec;
