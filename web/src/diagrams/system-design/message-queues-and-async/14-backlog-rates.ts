/**
 * Replaces the backlog decision flowchart (concepts.md "Little's Law and why
 * a busy queue explodes"). The question fans out to its three outcomes in one
 * row; one mode per answer. Captions use Little's Law, the utilization formula
 * and the M/M/1 worked numbers from the paragraphs before the figure; the
 * 60,000-message catch-up paragraph right after it is left to the page (the
 * controller's `queue` sim works it). Outcome labels are a title plus their
 * own detail so they fit a phone; the text version keeps the source wording.
 * Phones: the outcomes stack under the question, each fed by its own rail.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/14-backlog-rates",
  topic: "message-queues-and-async",
  family: "flow",
  title: "A backlog drains only when completions exceed arrivals",
  source: { kind: "mermaid", hash: "777e2b2bfd52f16b", heading: "Little's Law and why a busy queue explodes" },
  w: 640,
  h: 262,
  nodes: [
    { id: "i", x: 214, y: 6, w: 244, h: 56, lines: ["Compare the two rates", "arrival vs sustainable completion"] },
    { id: "d", x: 200, y: 88, w: 272, h: 52, shape: "decision", lines: ["Can workers finish more than arrive?"] },
    { id: "a", x: 4, y: 194, w: 216, h: 56, tone: "ok", lines: ["Backlog drains", "at completions minus arrivals"] },
    { id: "b", x: 244, y: 194, w: 184, h: 56, tone: "warn", lines: ["No spare drain capacity", "for the existing backlog"] },
    {
      id: "c",
      x: 452,
      y: 186,
      w: 184,
      h: 72,
      tone: "bad",
      lines: ["Backlog grows", "until capacity, traffic,", "or admission changes"],
    },
  ],
  edges: [
    { from: "i", to: "d", d: "M336 62 V86" },
    { from: "d", to: "a", label: "Yes, with spare capacity", d: "M200 114 H112 V192", lx: 119, ly: 172, lanchor: "start" },
    { from: "d", to: "b", label: "Rates are equal", d: "M336 140 V192", lx: 343, ly: 172, lanchor: "start" },
    { from: "d", to: "c", label: "No", d: "M472 114 H544 V184", lx: 551, ly: 172, lanchor: "start" },
  ],
  narrow: {
    w: 340,
    h: 446,
    nodes: {
      i: { x: 26, y: 6, w: 244, h: 56 },
      d: { x: 26, y: 88, w: 272, h: 52 },
      a: { x: 94, y: 176, w: 216, h: 56 },
      b: { x: 94, y: 272, w: 184, h: 56 },
      c: { x: 94, y: 368, w: 184, h: 72 },
    },
    // Nested rails: the nearest outcome takes the innermost rail, so no rail crosses a turn.
    edges: [
      { d: "M148 62 V86" },
      { d: "M72 140 V204 H92", lx: 96, ly: 166, lanchor: "start" },
      { d: "M58 140 V300 H92", lx: 96, ly: 262, lanchor: "start" },
      { d: "M44 140 V404 H92", lx: 96, ly: 358, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Rates",
      label: "All cases",
      on: ["i", "d", "a", "b", "c"],
      caption:
        "Little's Law gives L = λ × W: a stable pipeline completing 2,000 messages per second, each spending 0.25 seconds, holds 500 on average. Whether a backlog shrinks depends on the arrival rate against the completion rate workers can sustain.",
    },
    {
      id: "drain",
      group: "Rates",
      label: "Spare capacity",
      on: ["i", "d", "a"],
      caption: "Workers can finish more than arrives, so the backlog drains at completions minus arrivals.",
    },
    {
      id: "equal",
      group: "Rates",
      label: "Rates equal",
      on: ["i", "d", "b"],
      caption:
        "With equal rates, fleet utilization ρ = λ / (c × μ) is 100%, and an existing backlog has no spare drain capacity. Even at 95%, an M/M/1 worker capable of 100 messages per second has a 190 ms mean wait, 19 times the 10 ms at 50%.",
    },
    {
      id: "grow",
      group: "Rates",
      label: "Arrivals exceed",
      on: ["i", "d", "c"],
      caption: "When arrivals exceed what workers can finish, the backlog grows until capacity, traffic, or admission changes.",
    },
  ],
  text: [
    "Compare arrival rate with sustainable completion rate → Can workers finish more than arrive?",
    "Can workers finish more than arrive? → Backlog drains at completions minus arrivals (Yes, with spare capacity)",
    "Can workers finish more than arrive? → Existing backlog has no spare drain capacity (Rates are equal)",
    "Can workers finish more than arrive? → Backlog grows until capacity, traffic, or admission changes (No)",
  ],
};

export default spec;
