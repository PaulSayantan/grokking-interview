/**
 * Replaces the Merkle-tree repair flowchart (concepts.md "Merkle-tree repair:
 * comparing whole replicas cheaply"). The root question's Yes exits right; its
 * two No edges drop to the half-range questions, whose Yes / No outcomes sit
 * under them. One mode per case. Captions use the paragraph before the figure
 * and the "Building the tree" paragraph; the O(log N) paragraph right after the
 * figure is left to the page (the controller's `merkle` sim shows the descent).
 * Phones: the Yes outcome of each question sits under it, offset right, while
 * the No rail runs down the left; the root's second No takes the left gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "cap-theorem-and-consistency/09-merkle-descent",
  topic: "cap-theorem-and-consistency",
  family: "flow",
  title: "Merkle repair skips every range whose hashes match",
  source: { kind: "mermaid", hash: "00ff6eee7c492abb", heading: "Merkle-tree repair: comparing whole replicas cheaply" },
  w: 682,
  h: 270,
  nodes: [
    { id: "q", x: 236, y: 6, w: 206, h: 48, shape: "decision", lines: ["Are the root hashes equal?"] },
    { id: "done", x: 482, y: 6, w: 164, h: 48, tone: "ok", lines: ["Skip the entire range"] },
    { id: "left", x: 65, y: 110, w: 200, h: 48, shape: "decision", lines: ["Are the left hashes equal?"] },
    { id: "right", x: 409, y: 110, w: 208, h: 48, shape: "decision", lines: ["Are the right hashes equal?"] },
    { id: "l", x: 4, y: 214, w: 150, h: 44, tone: "ok", lines: ["Skip the left range"] },
    { id: "a", x: 176, y: 208, w: 150, h: 56, lines: ["Descend and repair", "differing leaves"] },
    { id: "r", x: 348, y: 214, w: 158, h: 44, tone: "ok", lines: ["Skip the right range"] },
    { id: "b", x: 528, y: 208, w: 150, h: 56, lines: ["Descend and repair", "differing leaves"] },
  ],
  edges: [
    { from: "q", to: "done", label: "Yes", d: "M442 30 H480", lx: 461, ly: 24 },
    { from: "q", to: "left", label: "No", d: "M298 54 V82 H165 V108", lx: 231, ly: 76 },
    { from: "q", to: "right", label: "No", d: "M380 54 V82 H513 V108", lx: 447, ly: 76 },
    { from: "left", to: "l", label: "Yes", d: "M125 158 V176 H79 V212", lx: 86, ly: 198, lanchor: "start" },
    { from: "left", to: "a", label: "No", d: "M205 158 V176 H251 V206", lx: 258, ly: 196, lanchor: "start" },
    { from: "right", to: "r", label: "Yes", d: "M471 158 V176 H427 V212", lx: 434, ly: 198, lanchor: "start" },
    { from: "right", to: "b", label: "No", d: "M555 158 V176 H603 V206", lx: 610, ly: 196, lanchor: "start" },
  ],
  narrow: {
    w: 340,
    h: 608,
    nodes: {
      q: { x: 26, y: 6, w: 206, h: 48 },
      done: { x: 150, y: 94, w: 164, h: 44 },
      left: { x: 26, y: 160, w: 200, h: 48 },
      l: { x: 164, y: 248, w: 150, h: 44 },
      a: { x: 26, y: 314, w: 150, h: 56 },
      right: { x: 26, y: 392, w: 208, h: 48 },
      r: { x: 156, y: 480, w: 158, h: 44 },
      b: { x: 26, y: 546, w: 150, h: 56 },
    },
    edges: [
      { d: "M191 54 V92", lx: 198, ly: 77, lanchor: "start" },
      { d: "M78 54 V158", lx: 85, ly: 110, lanchor: "start" },
      { d: "M26 30 H12 V416 H24", lx: 23, ly: 223, lrot: true },
      { d: "M194 208 V246", lx: 201, ly: 231, lanchor: "start" },
      { d: "M78 208 V312", lx: 85, ly: 264, lanchor: "start" },
      { d: "M194 440 V478", lx: 201, ly: 463, lanchor: "start" },
      { d: "M78 440 V544", lx: 85, ly: 496, lanchor: "start" },
    ],
  },
  initial: "tree",
  modes: [
    {
      id: "tree",
      group: "Case",
      label: "Tree",
      on: ["q", "done", "left", "right", "l", "a", "r", "b"],
      caption:
        "Two replicas each have 100 GB for the same range of keys, and only a few rows differ. Instead of sending the entire range, each replica builds a tree of hashes, and the comparison starts at the root.",
    },
    {
      id: "equal",
      group: "Case",
      label: "Roots equal",
      on: ["q", "done"],
      caption:
        "Each parent summarizes its children's hashes, so equal root hashes let the replicas skip the entire range. Building the tree still reads the underlying data, even when the replicas already agree.",
    },
    {
      id: "left",
      group: "Case",
      label: "Left differs",
      on: ["q", "left", "right", "a", "r"],
      caption:
        "Unequal roots send the comparison to both halves. Only the left hashes differ, so the replicas descend there to repair the differing leaves and skip the right range.",
    },
    {
      id: "both",
      group: "Case",
      label: "Both differ",
      on: ["q", "left", "right", "a", "b"],
      caption:
        "When both halves differ, the descent continues on both sides toward the differing leaves. Smaller leaf ranges locate differences more precisely, at the cost of more tree metadata.",
    },
  ],
};

export default spec;
