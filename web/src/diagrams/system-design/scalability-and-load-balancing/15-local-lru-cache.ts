/**
 * Replaces the local LRU cache hit / miss flowchart (concepts.md "Why local
 * caches are still useful ?"). Each branch of the decision is a mode; captions
 * come from that section's prose.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/15-local-lru-cache",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "With a local LRU cache, a hit skips the database",
  source: { kind: "mermaid", hash: "c137e8c922eaa56c", heading: "Why local caches are still useful ?" },
  w: 690,
  h: 370,
  nodes: [
    { id: "req", x: 290, y: 6, w: 140, h: 44, shape: "pill", lines: ["Request"] },
    { id: "app", x: 260, y: 90, w: 200, h: 56, lines: ["App Node A"] },
    { id: "cache", x: 4, y: 90, w: 160, h: 56, shape: "store", lines: ["Local LRU Cache"] },
    { id: "miss", x: 520, y: 90, w: 166, h: 56, tone: "ok", lines: ["Return profile"] },
    { id: "dec", x: 120, y: 200, w: 210, h: 60, shape: "decision", lines: ["Profile in local cache?"] },
    { id: "db", x: 380, y: 200, w: 200, h: 60, shape: "store", lines: ["Database"] },
    { id: "hit", x: 120, y: 312, w: 210, h: 52, tone: "ok", lines: ["Return cached profile"] },
  ],
  edges: [
    { from: "req", to: "app" },
    { from: "app", to: "dec", d: "M300 146 V198" },
    { from: "dec", to: "hit", label: "Yes" },
    { from: "dec", to: "db", label: "No" },
    { from: "db", to: "app", label: "Fetch profile", d: "M420 200 V148", lx: 427, ly: 178, lanchor: "start" },
    { from: "app", to: "cache", label: "Update cache", d: "M260 118 H166", lx: 212, ly: 112 },
    { from: "app", to: "miss" },
  ],
  // Phones: the miss outputs sit under the app; the database answer returns up the right gutter.
  narrow: {
    w: 340,
    h: 400,
    nodes: {
      req: { x: 95, y: 6, w: 150, h: 40 },
      app: { x: 26, y: 70, w: 288, h: 48 },
      cache: { x: 26, y: 160, w: 134, h: 48 },
      miss: { x: 180, y: 160, w: 134, h: 48 },
      dec: { x: 70, y: 250, w: 200, h: 54 },
      hit: { x: 26, y: 346, w: 170, h: 48 },
      db: { x: 218, y: 346, w: 96, h: 48 },
    },
    edges: [
      null,
      null,
      { ff: 0.205 },
      { ff: 0.9, tf: 1 / 3 },
      { d: "M314 370 H334 V94 H316", lx: 330, ly: 232, lrot: true },
      { d: "M60 118 V158", lx: 67, ly: 143, lanchor: "start" },
      { d: "M247 118 V158" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Both paths",
      on: ["req", "app", "cache", "miss", "dec", "db", "hit"],
      caption:
        "A local cache can store a disposable copy of data that the application can read again. An LRU cache evicts the Least Recently Used item when it needs space.",
    },
    {
      id: "hit",
      group: "Path",
      label: "Yes: cache hit",
      on: ["req", "app", "dec", "hit"],
      caption: "Yes: the profile is in App Node A's local cache, so it returns the cached profile without a trip to the database.",
    },
    {
      id: "miss",
      group: "Path",
      label: "No: cache miss",
      on: ["req", "app", "dec", "db", "cache", "miss"],
      caption:
        "No: App Node A fetches the profile from the database, updates its local LRU cache, and returns the profile. The cache is an optimization, not the authoritative source of truth.",
    },
  ],
};

export default spec;
