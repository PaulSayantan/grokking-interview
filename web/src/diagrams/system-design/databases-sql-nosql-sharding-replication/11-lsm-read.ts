/**
 * Replaces the LSM read flowchart (concepts.md "Where LSM reads pay: many
 * files per lookup"). The rail runs down the left (memory "No", filter "Yes");
 * each side exit goes right. Like the source, "Skip this file" has no loop
 * back. Captions quote the section's opening, the 20-SSTable paragraph before
 * the figure, and its mug example ("no", then "maybe"); none repeats the Bloom
 * filter paragraph right after it. Phones: each side outcome sits under its
 * question, offset right, while the rail runs down the left.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/11-lsm-read",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A read checks memory, then candidate SSTables",
  source: { kind: "mermaid", hash: "31fc12f8f23a8f98", heading: "Where LSM reads pay: many files per lookup" },
  w: 500,
  h: 470,
  nodes: [
    { id: "read", x: 70, y: 4, w: 100, h: 44, shape: "pill", lines: ["Read key k"] },
    { id: "memory", x: 45, y: 78, w: 150, h: 48, shape: "decision", lines: ["Found in memory?"] },
    { id: "ret", x: 260, y: 80, w: 236, h: 44, tone: "ok", lines: ["Return the appropriate version"] },
    { id: "file", x: 9, y: 166, w: 222, h: 44, lines: ["Consider a candidate SSTable"] },
    { id: "filter", x: 42, y: 240, w: 156, h: 48, shape: "decision", lines: ["File may contain k?"] },
    { id: "next", x: 260, y: 236, w: 170, h: 56, lines: ["Skip this file", "and consider the next"] },
    { id: "search", x: 30, y: 328, w: 180, h: 56, lines: ["Search the file index", "and relevant data"] },
    { id: "resolve", x: 30, y: 410, w: 180, h: 56, lines: ["Resolve visible value,", "tombstone, or absence"] },
  ],
  edges: [
    { from: "read", to: "memory", d: "M120 48 V76" },
    { from: "memory", to: "ret", label: "Yes", d: "M195 102 H258", lx: 226, ly: 96 },
    { from: "memory", to: "file", label: "No", d: "M120 126 V164", lx: 127, ly: 149, lanchor: "start" },
    { from: "file", to: "filter", d: "M120 210 V238" },
    { from: "filter", to: "next", label: "No", d: "M198 264 H258", lx: 228, ly: 258 },
    { from: "filter", to: "search", label: "Yes", d: "M120 288 V326", lx: 127, ly: 311, lanchor: "start" },
    { from: "search", to: "resolve", d: "M120 384 V408" },
  ],
  narrow: {
    w: 340,
    h: 586,
    nodes: {
      read: { x: 26, y: 6, w: 110, h: 44 },
      memory: { x: 26, y: 76, w: 160, h: 48 },
      ret: { x: 94, y: 150, w: 236, h: 44 },
      file: { x: 26, y: 222, w: 226, h: 44 },
      filter: { x: 26, y: 292, w: 160, h: 48 },
      next: { x: 94, y: 366, w: 220, h: 56 },
      search: { x: 26, y: 446, w: 226, h: 56 },
      resolve: { x: 26, y: 526, w: 226, h: 56 },
    },
    edges: [
      { d: "M60 50 V74" },
      { d: "M186 100 H250 V148", lx: 218, ly: 94 },
      { d: "M60 124 V220", lx: 67, ly: 140, lanchor: "start" },
      { d: "M60 266 V290" },
      { d: "M186 316 H250 V364", lx: 218, ly: 310 },
      { d: "M60 340 V444", lx: 67, ly: 358, lanchor: "start" },
      { d: "M60 502 V524" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Read path",
      on: ["read", "memory", "ret", "file", "filter", "next", "search", "resolve"],
      caption:
        "A read checks the memtable and any relevant immutable memtables, then candidate SSTables. Conceptually, it must find the newest version visible to that read.",
    },
    {
      id: "hit",
      group: "Path",
      label: "In memory",
      on: ["read", "memory", "ret"],
      caption:
        "If the key is found in memory, the read returns the appropriate version. Some simple layouts search newest data first and stop when the answer is known.",
    },
    {
      id: "skip",
      group: "Path",
      label: "Filter says no",
      on: ["read", "memory", "file", "filter", "next"],
      caption:
        "Without filtering, a missing key across 20 candidate SSTables might require 20 file searches. A per-file Bloom filter can reject files that definitely do not contain the key.",
    },
    {
      id: "maybe",
      group: "Path",
      label: "Filter says maybe",
      on: ["read", "memory", "file", "filter", "search", "resolve"],
      caption:
        "Another filter says “maybe” for the mug, so the reader checks that file's index. If the mug is absent there too, that was a false positive: extra work, not an incorrect returned product.",
    },
  ],
};

export default spec;
