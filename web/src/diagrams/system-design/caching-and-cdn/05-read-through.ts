/**
 * Replaces the read-through sequence (concepts.md "Read-through: put loading
 * in one place"). The cache participant's header splits the source label
 * "Cache layer and loader" over two lines. Captions quote that section.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/05-read-through",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "Read-through: the cache's loader handles the miss",
  source: { kind: "mermaid", hash: "5b169b89ecb1d41d", heading: "Read-through: put loading in one place" },
  participants: [
    { id: "a", label: "Application" },
    { id: "c", label: "Cache layer", detail: "and loader" },
    { id: "d", label: "Database" },
  ],
  intro:
    "The application calls cache.get(k). On a hit, the cache returns the value; on a miss, its loader reads the database, stores the result, and returns it.",
  steps: [
    {
      from: "a",
      to: "c",
      label: "GET user:42",
      caption: "The application sees one read interface: it asks the cache layer for user:42.",
    },
    {
      from: "c",
      to: "d",
      label: "Load profile on miss",
      caption: "On a miss, the cache's loader reads the database. Loading logic lives in one place.",
    },
    {
      from: "d",
      to: "c",
      label: "Profile",
      reply: true,
      caption: "The database returns the profile. A cold miss is still slow: moving the loader does not remove the database read.",
    },
    { kind: "note", over: ["c"], text: "Store the result with its TTL", caption: "The loader stores the result with its TTL." },
    {
      from: "c",
      to: "a",
      label: "Profile",
      reply: true,
      caption:
        "The cache returns the profile. Redis and Memcached do not automatically become read-through caches; a wrapper or service must supply that behavior.",
    },
  ],
};

export default spec;
