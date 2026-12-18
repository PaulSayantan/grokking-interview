/**
 * Replaces the retry feedback-loop flowchart (concepts.md "Retry
 * amplification, retry budgets and metastable failures"). The loop is drawn
 * as a closed cycle (time out, retry, add load, time out again); the capped
 * exit drops below the retry. Modes: the loop and the capped path. Captions
 * use the layered 3 × 3 × 3 example, the one-layer 1.75-attempt example and
 * the retry-ownership bullets; the metastable-failure paragraph right after the
 * figure is left to the page, and the retry-budget numbers are left to the
 * controller's `retryamp` sim. Phones: one column, the loop takes the left
 * gutter and the capped exit drops down the right.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/15-retry-loop",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Retries add load to a slowdown unless retry traffic is capped",
  source: {
    kind: "mermaid",
    hash: "f70c9ba67ef17c9c",
    heading: "Retry amplification, retry budgets and metastable failures",
  },
  w: 500,
  h: 296,
  nodes: [
    { id: "t", x: 10, y: 6, w: 206, h: 44, shape: "pill", lines: ["Short downstream slowdown"] },
    { id: "f", x: 23, y: 76, w: 180, h: 44, tone: "warn", lines: ["More requests time out"] },
    { id: "r", x: 4, y: 146, w: 218, h: 44, lines: ["Callers retry timed-out work"] },
    { id: "h", x: 262, y: 146, w: 234, h: 44, tone: "bad", lines: ["Retries add load and fill queues"] },
    { id: "s", x: 18, y: 236, w: 190, h: 56, tone: "ok", lines: ["Leave capacity", "for new work and recovery"] },
  ],
  edges: [
    { from: "t", to: "f", d: "M113 50 V74" },
    { from: "f", to: "r", d: "M113 120 V144" },
    { from: "r", to: "h", d: "M222 168 H260" },
    { from: "h", to: "f", d: "M379 146 V98 H205" },
    { from: "r", to: "s", label: "Cap or suppress retry traffic", d: "M113 190 V234", lx: 120, ly: 216, lanchor: "start" },
  ],
  narrow: {
    w: 340,
    h: 366,
    nodes: {
      t: { x: 26, y: 6, w: 206, h: 44 },
      f: { x: 26, y: 76, w: 180, h: 44 },
      r: { x: 26, y: 146, w: 218, h: 44 },
      h: { x: 26, y: 216, w: 234, h: 44 },
      s: { x: 124, y: 304, w: 190, h: 56 },
    },
    edges: [
      { d: "M129 50 V74" },
      { d: "M129 120 V144" },
      { d: "M129 190 V214" },
      { d: "M26 238 H12 V98 H24" },
      { d: "M244 168 H296 V302", lx: 289, ly: 288, lanchor: "end" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Both paths",
      on: ["t", "f", "r", "h", "s"],
      caption:
        "This is retry amplification: attempts multiply when each upper-layer retry starts a fresh lower-layer retry sequence. If three layers each allow three total attempts, the deepest service can see 3 × 3 × 3 = 27 attempts for one original request.",
    },
    {
      id: "loop",
      group: "Path",
      label: "Retry loop",
      on: ["t", "f", "r", "h"],
      caption:
        "Even one layer can add a lot of work: with an independent 50% chance that each attempt fails and three total attempts, requests average 1 + 0.5 + 0.25 = 1.75 attempts. Failures in an outage are often correlated, so use measured success and retry rates.",
    },
    {
      id: "cap",
      group: "Path",
      label: "Capped retries",
      on: ["t", "f", "r", "s"],
      caption:
        "Give one layer ownership of retries, and cap attempts and elapsed time, with exponential backoff and full jitter. These controls leave some transient failures unretried, and they preserve resources for first attempts and recovery.",
    },
  ],
  text: [
    "Short downstream slowdown → More requests time out",
    "More requests time out → Callers retry timed-out work",
    "Callers retry timed-out work → Retries add load and fill queues",
    "Retries add load and fill queues → More requests time out",
    "Callers retry timed-out work → Leave capacity for new work and recovery (Cap or suppress retry traffic)",
  ],
};

export default spec;
