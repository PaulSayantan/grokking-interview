/**
 * New figure for "Start with recency, frequency, and insertion order": the
 * section's three-entry cache (FIFO → A, LRU → B, LFU → C), then a replay of
 * the scan-pollution paragraph: a hot set, a one-time scan, the hot set again.
 * The replay's keys and sizes are illustrative (stated in the note).
 */
import type { EvictionSim } from "../../schema";

const spec: EvictionSim = {
  id: "caching-and-cdn/new-eviction-playground",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "eviction",
  title: "Which entry each policy evicts",
  source: { kind: "new", heading: "Start with recency, frequency, and insertion order", placement: "end-of-section" },
  entries: [
    { id: "A", inserted: "first", lastUsed: "just now", uses: "higher (assumed)" },
    { id: "B", inserted: "after A", lastUsed: "an hour ago", uses: "higher (assumed)" },
    { id: "C", inserted: "after A", lastUsed: "after B", uses: "only once" },
  ],
  victims: [
    {
      policy: "lru",
      label: "LRU",
      victim: "B",
      caption: "LRU evicts the entry untouched for the longest time, so it chooses B, last used an hour ago.",
    },
    {
      policy: "lfu",
      label: "LFU",
      victim: "C",
      caption: "LFU evicts the least frequently accessed entry, so it chooses C, assuming its count is the lowest.",
    },
    {
      policy: "fifo",
      label: "FIFO",
      victim: "A",
      caption: "FIFO evicts the oldest inserted entry, so it chooses A even though A was used just now: a frequently used item still leaves when its turn arrives.",
    },
  ],
  replay: { capacity: 4, hot: ["H1", "H2", "H3", "H4"], rounds: 3, scan: 6, after: 2 },
  note: "The replay is illustrative: a four-slot cache, made-up keys, and a simple LFU that breaks ties by least recent use. A one-time scan pollutes LRU (and FIFO) by evicting the hot set. Real LFU must also age its counts, or yesterday's popular item keeps an inflated count.",
};

export default spec;
