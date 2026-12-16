/**
 * Replaces the two-writer SET race (concepts.md "Why delete after a write
 * instead of setting the new value?"). Captions quote that section: writes
 * completing in different orders, the stale SET, and why a delete is safe.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/04-set-race",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "The older writer reaches the cache last",
  source: { kind: "mermaid", hash: "f19d5646d872557f", heading: "Why delete after a write instead of setting the new value?" },
  participants: [
    { id: "a", label: "Writer A" },
    { id: "b", label: "Writer B" },
    { id: "d", label: "Database" },
    { id: "c", label: "Cache" },
  ],
  intro:
    "Database writes and cache writes can complete in different orders. Suppose writer A stores name V1 and writer B stores the newer name V2.",
  steps: [
    { from: "a", to: "d", label: "Store V1", caption: "Writer A stores name V1 in the database." },
    { from: "b", to: "d", label: "Store V2", caption: "Writer B stores the newer name V2." },
    { from: "b", to: "c", label: "SET V2", caption: "Writer B sets V2 in the cache." },
    {
      kind: "note",
      over: ["a", "c"],
      text: "A was delayed after its database write",
      tone: "warn",
      caption: "Writer A was delayed after its database write.",
    },
    {
      from: "a",
      to: "c",
      label: "SET V1",
      caption: "The older writer arrives at the cache last. A plain SET does not know that its value is old.",
    },
    {
      kind: "note",
      over: ["d", "c"],
      text: "Database has V2, but cache now has V1",
      tone: "bad",
      caption:
        "The database has V2, but the cache now has V1. A delete carries no old value that can overwrite a newer one, and deleting the same key twice still leaves it absent.",
    },
  ],
};

export default spec;
