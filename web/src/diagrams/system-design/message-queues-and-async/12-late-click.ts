/**
 * Replaces the late-click flowchart (concepts.md "Count events that arrive out
 * of order"). The eyebrows name the two clocks the paragraph before the figure
 * defines: event time and processing time. The decision keeps its question as
 * the title and moves the window's span to a detail line so it fits a phone;
 * the late-event policy keeps its three options as a detail. One mode per
 * answer. Captions use the paragraph before the figure and the window
 * definitions; the watermark paragraph right after the figure is left to the
 * page (the controller's `windows` sim shows it).
 * Phones: Yes sits under the decision, offset right; No runs down the left.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/12-late-click",
  topic: "message-queues-and-async",
  family: "flow",
  title: "A late click still belongs to the window of its event time",
  source: { kind: "mermaid", hash: "2951aa96784e9abd", heading: "Count events that arrive out of order" },
  w: 490,
  h: 252,
  nodes: [
    { id: "e", x: 4, y: 6, w: 210, h: 60, eyebrow: "EVENT TIME", lines: ["Click happened at 12:04:50"] },
    { id: "r", x: 248, y: 6, w: 236, h: 60, eyebrow: "PROCESSING TIME", lines: ["Worker receives it at 12:05:20"] },
    {
      id: "q",
      x: 109,
      y: 96,
      w: 270,
      h: 56,
      shape: "decision",
      lines: ["Can the window still accept updates?", "12:00 to 12:05 window"],
    },
    { id: "a", x: 4, y: 196, w: 212, h: 44, tone: "ok", lines: ["Add one click to that window"] },
    { id: "b", x: 256, y: 190, w: 218, h: 56, tone: "warn", lines: ["Apply late-event policy", "correct, route aside, or drop"] },
  ],
  edges: [
    { from: "e", to: "r", d: "M214 36 H246" },
    { from: "r", to: "q", d: "M300 66 V94" },
    { from: "q", to: "a", label: "Yes", d: "M109 124 H60 V194", lx: 85, ly: 118 },
    { from: "q", to: "b", label: "No", d: "M379 124 H430 V188", lx: 405, ly: 118 },
  ],
  narrow: {
    w: 340,
    h: 406,
    nodes: {
      e: { x: 26, y: 6, w: 210, h: 60 },
      r: { x: 26, y: 92, w: 236, h: 60 },
      q: { x: 26, y: 178, w: 270, h: 56 },
      a: { x: 102, y: 274, w: 212, h: 44 },
      b: { x: 26, y: 344, w: 218, h: 56 },
    },
    edges: [
      { d: "M131 66 V90" },
      { d: "M131 152 V176" },
      { d: "M250 234 V272", lx: 257, ly: 257, lanchor: "start" },
      { d: "M50 234 V342", lx: 57, ly: 300, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Window",
      label: "Both cases",
      on: ["e", "r", "q", "a", "b"],
      caption:
        "The click that happened at 12:04:50 belongs in the 12:00–12:05 window even if it arrives at 12:05:20. The timestamp at the source is event time; the time the worker handles it is processing time.",
    },
    {
      id: "open",
      group: "Window",
      label: "Still open",
      on: ["e", "r", "q", "a"],
      caption:
        "If the 12:00–12:05 window can still accept updates, the worker adds one click to it by event time. Tumbling windows are fixed and non-overlapping, so the click lands in exactly one count.",
    },
    {
      id: "closed",
      group: "Window",
      label: "Closed",
      on: ["e", "r", "q", "b"],
      caption:
        "If the window can no longer accept updates, the click is late for it. A late-event policy decides whether to correct the count, route the event aside, or drop it.",
    },
  ],
};

export default spec;
