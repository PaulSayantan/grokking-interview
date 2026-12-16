/**
 * Replaces the key-splitting fan-out (concepts.md "Key splitting: create
 * several read copies"). One static figure: every copy is an equal random
 * choice, so there are no paths to switch between. The caption quotes the
 * subsection's four-copy example. Wide: a tree with the outer copies fed from
 * the readers' sides; phones: the copies hang off one rail.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/16-key-splitting",
  topic: "caching-and-cdn",
  family: "flow",
  title: "Four read copies split one hot key",
  source: { kind: "mermaid", hash: "e45d201cf87a7953", heading: "Key splitting: create several read copies" },
  w: 578,
  h: 180,
  nodes: [
    { id: "readers", x: 214, y: 6, w: 150, h: 56, shape: "pill", lines: ["24,000 reads/s", "random choice"] },
    { id: "a", x: 4, y: 110, w: 120, h: 64, lines: ["hotkey:0", "on Node A", "about 6,000/s"] },
    { id: "b", x: 154, y: 110, w: 120, h: 64, lines: ["hotkey:1", "on Node B", "about 6,000/s"] },
    { id: "c", x: 304, y: 110, w: 120, h: 64, lines: ["hotkey:2", "on Node C", "about 6,000/s"] },
    { id: "d", x: 454, y: 110, w: 120, h: 64, lines: ["hotkey:3", "on Node D", "about 6,000/s"] },
  ],
  edges: [
    { from: "readers", to: "a", d: "M214 34 H64 V108" },
    { from: "readers", to: "b", d: "M259 62 V86 H214 V108" },
    { from: "readers", to: "c", d: "M319 62 V86 H364 V108" },
    { from: "readers", to: "d", d: "M364 34 H514 V108" },
  ],
  // Phones: the copies in one column, each branching off a shared rail from the readers.
  narrow: {
    w: 340,
    h: 414,
    nodes: {
      readers: { x: 65, y: 6, w: 150, h: 56 },
      a: { x: 135, y: 86, w: 130, h: 64 },
      b: { x: 135, y: 172, w: 130, h: 64 },
      c: { x: 135, y: 258, w: 130, h: 64 },
      d: { x: 135, y: 344, w: 130, h: 64 },
    },
    edges: [{ d: "M95 62 V118 H133" }, { d: "M95 62 V204 H133" }, { d: "M95 62 V290 H133" }, { d: "M95 62 V376 H133" }],
  },
  modes: [
    {
      id: "split",
      label: "Four copies",
      on: ["readers", "a", "b", "c", "d"],
      caption:
        "Store the same logical value under several physical keys, such as hotkey:0..N-1, and let readers choose a copy at random. With four well-distributed copies, the 24,000 reads become roughly 6,000 reads per second per copy.",
    },
  ],
};

export default spec;
