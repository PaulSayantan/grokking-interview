/**
 * Replaces the expiry-versus-eviction flowchart (concepts.md "Eviction
 * policies (LRU, LFU, FIFO, TTL, and variants)"). Captions quote that
 * section's eviction and expiry definitions and its "TTL is still needed"
 * paragraphs. Yes runs right and No runs down (wide); on phones each No takes
 * a gutter, left for the TTL question and right for memory pressure, so the
 * two never meet at the same port.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/09-expiry-or-eviction",
  topic: "caching-and-cdn",
  family: "flow",
  title: "Expiry and eviction answer different questions",
  source: { kind: "mermaid", hash: "4294e7edca5964e0", heading: "Eviction policies (LRU, LFU, FIFO, TTL, and variants)" },
  w: 434,
  h: 304,
  nodes: [
    { id: "entry", x: 47, y: 4, w: 130, h: 44, shape: "pill", lines: ["Cached entry"] },
    { id: "age", x: 24, y: 74, w: 176, h: 48, shape: "decision", lines: ["Has its TTL expired?"] },
    { id: "expire", x: 270, y: 70, w: 160, h: 56, lines: ["Expiry", "reload or revalidate"] },
    { id: "full", x: 10, y: 162, w: 204, h: 48, shape: "decision", lines: ["Is there memory pressure?"] },
    { id: "keep", x: 42, y: 250, w: 140, h: 48, tone: "ok", lines: ["Keep the entry"] },
    { id: "policy", x: 270, y: 158, w: 146, h: 56, tone: "warn", lines: ["Eviction policy", "chooses a victim"] },
  ],
  edges: [
    { from: "entry", to: "age" },
    { from: "age", to: "expire", label: "Yes" },
    { from: "age", to: "full", label: "No" },
    { from: "full", to: "keep", label: "No" },
    { from: "full", to: "policy", label: "Yes" },
  ],
  narrow: {
    w: 340,
    h: 470,
    nodes: {
      entry: { x: 105, y: 6, w: 130, h: 44 },
      age: { x: 26, y: 76, w: 288, h: 48 },
      expire: { x: 26, y: 164, w: 288, h: 56 },
      full: { x: 26, y: 246, w: 288, h: 48 },
      policy: { x: 26, y: 334, w: 288, h: 56 },
      keep: { x: 26, y: 416, w: 288, h: 48 },
    },
    edges: [null, null, { fromSide: "l", toSide: "l" }, { fromSide: "r", toSide: "r" }, null],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Path",
      label: "Both questions",
      on: ["entry", "age", "expire", "full", "keep", "policy"],
      caption:
        "An eviction policy chooses a victim when memory is scarce. Expiry answers a different question: is this copy still allowed to be used?",
    },
    {
      id: "expired",
      group: "Path",
      label: "TTL expired",
      on: ["entry", "age", "expire"],
      caption:
        "An expired item may need refreshing even when memory is plentiful. The TTL is also a backstop: a missed invalidation then has a chance to recover.",
    },
    {
      id: "keep",
      group: "Path",
      label: "No pressure",
      on: ["entry", "age", "full", "keep"],
      caption:
        "An unexpired entry stays while there is no memory pressure. LRU and LFU answer memory questions; they do not know that a user's profile changed in the database.",
    },
    {
      id: "evict",
      group: "Path",
      label: "Memory pressure",
      on: ["entry", "age", "full", "policy"],
      caption:
        "When memory is scarce, the eviction policy chooses a victim that future requests are unlikely to need. A useful item may be evicted even when its TTL has not expired.",
    },
  ],
};

export default spec;
