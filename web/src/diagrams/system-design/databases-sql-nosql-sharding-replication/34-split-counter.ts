/**
 * Replaces the 32-suffix counter flowchart (concepts.md "Spreading the writes
 * of one row"). Two real paths: increments fan out to the suffixed keys, and a
 * read of the total fans in from all of them. Numbers are the section's own
 * (24,000 increments/s, 32 keys, about 750 each); the 24,000 / 32 arithmetic
 * paragraph right after the figure is left to the page. Phones stack the
 * three counters: the fan-out takes the left rail, the fan-in the right one.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/34-split-counter",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Split one hot counter into 32 keys",
  source: { kind: "mermaid", hash: "ff850bb40c79ed81", heading: "Spreading the writes of one row" },
  w: 582,
  h: 322,
  nodes: [
    { id: "updates", x: 208, y: 6, w: 166, h: 44, shape: "pill", lines: ["24,000 increments/s"] },
    { id: "route", x: 176, y: 76, w: 230, h: 48, lines: ["Choose one of 32 counter keys"] },
    { id: "a", x: 4, y: 164, w: 170, h: 56, lines: ["sale#0", "about 750 increments/s"] },
    { id: "b", x: 206, y: 164, w: 170, h: 56, lines: ["sale#1", "about 750 increments/s"] },
    { id: "rest", x: 408, y: 164, w: 170, h: 56, lines: ["Other suffixes", "similar expected load"] },
    { id: "sum", x: 184, y: 260, w: 214, h: 56, lines: ["Read all 32 partial counters", "and sum"] },
  ],
  edges: [
    { from: "updates", to: "route" },
    { from: "route", to: "a", d: "M220 124 V144 H89 V162" },
    { from: "route", to: "b", d: "M291 124 V162" },
    { from: "route", to: "rest", d: "M362 124 V144 H493 V162" },
    { from: "a", to: "sum", d: "M89 220 V240 H220 V258" },
    { from: "b", to: "sum", d: "M291 220 V258" },
    { from: "rest", to: "sum", d: "M493 220 V240 H362 V258" },
  ],
  narrow: {
    w: 340,
    h: 458,
    nodes: {
      updates: { x: 87, y: 6, w: 166, h: 44 },
      route: { x: 55, y: 76, w: 230, h: 48 },
      a: { x: 100, y: 150, w: 170, h: 56 },
      b: { x: 100, y: 232, w: 170, h: 56 },
      rest: { x: 100, y: 314, w: 170, h: 56 },
      sum: { x: 63, y: 396, w: 214, h: 56 },
    },
    edges: [
      { d: "M170 50 V74" },
      { d: "M70 124 V178 H98" },
      { d: "M70 124 V260 H98" },
      { d: "M70 124 V342 H98" },
      { d: "M270 178 H300 V424 H279" },
      { d: "M270 260 H300 V424 H279" },
      { d: "M270 342 H300 V424 H279" },
    ],
  },
  initial: "write",
  modes: [
    {
      id: "write",
      group: "Follow",
      label: "Write path",
      on: ["updates", "route", "a", "b", "rest"],
      caption:
        "Write sharding creates several physical counters for one logical total, with distinct partition-key suffixes such as sale#0 through sale#31. A random suffix spreads increments.",
    },
    {
      id: "read",
      group: "Follow",
      label: "Read the total",
      on: ["a", "b", "rest", "sum"],
      caption:
        "Reading the entire logical set still needs all relevant buckets. The price is read fan-out and a more complicated snapshot of the total.",
    },
  ],
};

export default spec;
