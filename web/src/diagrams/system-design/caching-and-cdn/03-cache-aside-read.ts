/**
 * Replaces the cache-aside read sequence (concepts.md "Follow one read and one
 * write"). The source's alt block becomes two frames: a usable entry, and a
 * missing one. Captions quote the section's opening, its missing-marker note
 * and the paragraph under the diagram.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/03-cache-aside-read",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "Cache-aside: on a miss, the application fills the cache",
  source: { kind: "mermaid", hash: "97b95a7edc5db415", heading: "Follow one read and one write" },
  participants: [
    { id: "a", label: "Application" },
    { id: "c", label: "Cache" },
    { id: "d", label: "Database" },
  ],
  intro:
    "In cache-aside, also called lazy loading, the application owns the loading logic. The database does not need to know that the cache exists.",
  frames: [
    { label: "Entry exists and is usable", from: 1, to: 1 },
    { label: "Entry is missing", from: 2, to: 5 },
  ],
  steps: [
    { from: "a", to: "c", label: "GET user:42", caption: "The application needs user:42, so it checks the cache first." },
    {
      from: "c",
      to: "a",
      label: "Cached profile",
      reply: true,
      caption: "If the entry exists and is usable, the cache returns the cached profile.",
    },
    {
      from: "c",
      to: "a",
      label: "Miss",
      reply: true,
      caption:
        'If the cache has no entry, the application sees a miss. Use an explicit missing marker if null is a valid cached result; otherwise a cached "not found" value may be mistaken for a miss.',
    },
    {
      from: "a",
      to: "d",
      label: "Read user:42",
      caption: "On a miss, the application reads user:42 from the database, the source of truth.",
    },
    { from: "d", to: "a", label: "Profile", reply: true, caption: "The database returns the profile." },
    {
      from: "a",
      to: "c",
      label: "SET profile with TTL",
      caption:
        "The application puts a copy in the cache, with a TTL, for the next request. Only requested data enters the cache, which makes cache-aside memory-efficient for a large dataset with a smaller working set.",
    },
  ],
};

export default spec;
