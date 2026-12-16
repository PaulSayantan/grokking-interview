/**
 * Replaces the write-through sequence (concepts.md "Write-through: wait for
 * the database before success"). Captions quote that section, including its
 * note that the database-first ordering is one implementation among several.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/06-write-through",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "Write-through: success waits for the database",
  source: { kind: "mermaid", hash: "9ae96e34ef3006a1", heading: "Write-through: wait for the database before success" },
  participants: [
    { id: "a", label: "Application" },
    { id: "c", label: "Write-through layer" },
    { id: "d", label: "Database" },
  ],
  intro:
    "The application calls cache.put(k,v). The cache layer writes the database synchronously, updates its copy, and reports success only after the required work succeeds.",
  steps: [
    {
      from: "a",
      to: "c",
      label: "PUT user:42 = V2",
      caption: "The application writes V2 for user:42 through the write-through layer.",
    },
    {
      from: "c",
      to: "d",
      label: "Write V2 synchronously",
      caption: "The layer writes V2 to the database synchronously. Every write now pays for the database path and cache maintenance.",
    },
    {
      from: "d",
      to: "c",
      label: "Commit succeeded",
      reply: true,
      caption: "The commit succeeds. This sequence shows database-first ordering; implementations differ.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Update or reconcile the cached item",
      caption:
        "The layer updates or reconciles its cached item. If the database commits and the cache update fails, the layer must invalidate, repair, or prevent a stale read.",
    },
    {
      from: "c",
      to: "a",
      label: "Acknowledge success",
      reply: true,
      caption: "Only then does the layer acknowledge success. The defining property is that a successful acknowledgement does not precede the database write.",
    },
  ],
};

export default spec;
