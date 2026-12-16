/**
 * Replaces the write-back sequence (concepts.md "Write-back (write-behind)").
 * The 10,000-increment counter and the crash-before-flush window come from
 * that section and its "Why batching helps" and "Follow the failure window"
 * subsections.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/07-write-back",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "Write-back: acknowledge now, flush a batch later",
  source: { kind: "mermaid", hash: "0485a0920aeb372a", heading: "Write-back (write-behind)" },
  participants: [
    { id: "a", label: "Application" },
    { id: "c", label: "Write-back cache" },
    { id: "f", label: "Background flusher" },
    { id: "d", label: "Database" },
  ],
  intro:
    "Write-back, also called write-behind, accepts writes into the cache and updates the database later. The application receives an acknowledgement before the database has the new value.",
  steps: [
    {
      from: "a",
      to: "c",
      label: "Update counter",
      caption: "A view counter receives an increment, and the application writes it to the write-back cache.",
    },
    {
      from: "c",
      to: "a",
      label: "Acknowledge now",
      reply: true,
      caption:
        "The cache acknowledges before the database has the new value. During that interval, the cache or its durable backing log holds the newest state.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Track the key as dirty",
      tone: "warn",
      caption:
        "A dirty key has a change that has not yet reached the database. If the cache crashes before flushing and it held the only copy, the acknowledged write is gone.",
    },
    { from: "f", to: "c", label: "Collect pending changes", caption: "Later, the background flusher collects the pending changes." },
    {
      from: "c",
      to: "f",
      label: "Latest values or accumulated deltas",
      reply: true,
      caption:
        "It receives the latest values or accumulated deltas. The flusher can combine repeated changes to one key; this is called coalescing.",
    },
    {
      from: "f",
      to: "d",
      label: "Flush a batch later",
      caption:
        "The batch reaches the database later: 10,000 increments to one counter might become one SQL UPDATE that adds 10,000. The flusher must avoid applying the same increment twice after a retry.",
    },
  ],
};

export default spec;
