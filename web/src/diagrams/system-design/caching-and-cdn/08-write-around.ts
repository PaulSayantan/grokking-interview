/**
 * Replaces the write-around flowchart (concepts.md "Write-around"). The write
 * path runs along the top row and the read path along the bottom; the Miss
 * edge climbs from the cache check into the database. Captions quote that
 * section, including its nightly-import example and the stale-hit warning.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/08-write-around",
  topic: "caching-and-cdn",
  family: "flow",
  title: "Write-around: writes skip the cache, later reads fill it",
  source: { kind: "mermaid", hash: "bd815cf32f33ea4b", heading: "Write-around" },
  w: 498,
  h: 168,
  nodes: [
    { id: "import", x: 9, y: 8, w: 110, h: 56, shape: "pill", lines: ["Bulk import", "or write"] },
    { id: "db", x: 169, y: 8, w: 120, h: 56, shape: "store", lines: ["Database"] },
    { id: "fill", x: 339, y: 8, w: 130, h: 56, lines: ["Fill cache", "only when read"] },
    { id: "reader", x: 4, y: 112, w: 120, h: 48, shape: "pill", lines: ["Later read"] },
    { id: "cache", x: 174, y: 112, w: 110, h: 48, shape: "decision", lines: ["Cached?"] },
    { id: "ret", x: 334, y: 112, w: 160, h: 48, tone: "ok", lines: ["Return cached value"] },
  ],
  edges: [
    { from: "import", to: "db" },
    { from: "reader", to: "cache" },
    { from: "cache", to: "ret", label: "Hit" },
    { from: "cache", to: "db", label: "Miss" },
    { from: "db", to: "fill" },
  ],
  // Phones: two columns, write path left and read path right; Miss crosses between them.
  narrow: {
    w: 340,
    h: 242,
    nodes: {
      import: { x: 21, y: 6, w: 110, h: 56 },
      reader: { x: 192, y: 10, w: 120, h: 48 },
      db: { x: 16, y: 92, w: 120, h: 56 },
      cache: { x: 197, y: 96, w: 110, h: 48 },
      fill: { x: 11, y: 180, w: 130, h: 56 },
      ret: { x: 172, y: 184, w: 160, h: 48 },
    },
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "All",
      on: ["import", "db", "fill", "reader", "cache", "ret"],
      caption:
        "Write-around sends writes directly to the database and does not populate the cache just because a write occurred. This avoids cache pollution: spending memory on cold entries and pushing out hot ones.",
    },
    {
      id: "write",
      group: "Path",
      label: "Write",
      on: ["import", "db"],
      caption:
        "Suppose a nightly job imports millions of catalog rows, most of which will not be read this week. Putting them all in Redis would evict items that users actually need.",
    },
    {
      id: "hit",
      group: "Path",
      label: "Read hit",
      on: ["reader", "cache", "ret"],
      caption:
        "The read path can still use cache-aside or read-through. If an update changes an item that is already cached, invalidate or refresh that old copy; otherwise write-around leaves a stale hit.",
    },
    {
      id: "miss",
      group: "Path",
      label: "Read miss",
      on: ["reader", "cache", "db", "fill"],
      caption:
        "For a new or invalidated item, the first later read misses and pays the database cost. The cache is filled only when the item is read.",
    },
  ],
};

export default spec;
