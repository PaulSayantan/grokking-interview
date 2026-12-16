/**
 * Replaces the stale-refill race sequence (concepts.md "Trace the
 * stale-refill race"). Narration comes from that subsection: delete-after-
 * write is followed exactly, yet a slow reader still refills the empty key
 * with V1, and a short TTL only helps the cache recover later.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/21-stale-refill-race",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "A slow reader refills the cache with V1",
  source: { kind: "mermaid", hash: "2fc60e1103b4dd0b", heading: "Trace the stale-refill race" },
  participants: [
    { id: "r", label: "Reader" },
    { id: "w", label: "Writer" },
    { id: "c", label: "Cache" },
    { id: "d", label: "Database" },
  ],
  intro:
    "Delete-after-write avoids setting an older writer's value over a newer one. It does not stop a slow reader from refilling an empty key with old data.",
  steps: [
    { from: "r", to: "c", label: "GET user:42", caption: "The reader asks the cache for user:42." },
    {
      from: "c",
      to: "r",
      label: "Miss",
      reply: true,
      caption: "The lookup misses, so the reader must load the profile and fill the cache itself.",
    },
    { from: "r", to: "d", label: "Read profile", caption: "The reader reads the profile from the database." },
    { from: "d", to: "r", label: "V1", reply: true, caption: "The database still holds V1, so the reader gets V1." },
    {
      kind: "note",
      over: ["r"],
      text: "Reader pauses before filling the cache",
      tone: "warn",
      caption: "The reader pauses before filling the cache.",
    },
    { from: "w", to: "d", label: "Commit V2", caption: "Meanwhile, a writer commits V2 to the database." },
    {
      from: "w",
      to: "c",
      label: "DELETE user:42",
      caption: "Then the writer deletes user:42 from the cache. The write happened before the delete, exactly as recommended.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Key is already absent",
      caption: "The key is already absent, so the delete has nothing to remove.",
    },
    {
      from: "r",
      to: "c",
      label: "SET V1 with a new TTL",
      caption: "The slow reader resumes and refills the empty key with old data: V1, with a new TTL.",
    },
    {
      kind: "note",
      over: ["c", "d"],
      text: "Cache has V1, database has V2",
      tone: "bad",
      caption:
        "The race still occurred: the cache has V1 while the database has V2. A short TTL helps the cache recover later, but it does not prevent this stale insertion.",
    },
  ],
};

export default spec;
