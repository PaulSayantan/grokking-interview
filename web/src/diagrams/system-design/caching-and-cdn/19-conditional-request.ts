/**
 * Replaces the conditional-request sequence (concepts.md "Telling caches what
 * to keep: HTTP headers and purges", "Conditional requests: ask whether the
 * copy changed"). The diagram's alt / else branches are two frames; stepping
 * walks the unchanged branch, then the changed one. Narration comes from that
 * subsection and the section's representation paragraph.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/19-conditional-request",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "A conditional request revalidates a stale copy",
  source: { kind: "mermaid", hash: "bb3a8f466351e72d", heading: "Telling caches what to keep: HTTP headers and purges" },
  participants: [
    { id: "c", label: "Cache" },
    { id: "o", label: "Origin", detail: "or validating upstream" },
  ],
  intro:
    "An ETag is a validator identifying a representation version. A cache can send its saved ETag in If-None-Match to ask whether its copy changed.",
  frames: [
    { label: "Representation is unchanged", from: 2, to: 3 },
    { label: "Representation has changed", from: 4, to: 5 },
  ],
  steps: [
    {
      kind: "note",
      over: ["c"],
      text: "Stored response is stale, ETag is v7",
      tone: "warn",
      caption: "The cache's stored response is stale. Its saved ETag, v7, identifies the representation version it holds.",
    },
    {
      from: "c",
      to: "o",
      label: "GET with If-None-Match: v7",
      caption:
        "The cache sends its saved ETag in If-None-Match. Alternatively, it can use the saved Last-Modified time in If-Modified-Since.",
    },
    {
      from: "o",
      to: "c",
      label: "304 Not Modified with no response body",
      reply: true,
      caption:
        "If the representation is unchanged, the answer is 304 Not Modified with no response body. That saves retransmitting the body, but it still costs a validation request and may require work upstream.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Update metadata and reuse stored body",
      tone: "ok",
      caption:
        "The cache updates its metadata and reuses the stored body. Validation can sometimes be answered by another cache rather than the origin itself.",
    },
    {
      from: "o",
      to: "c",
      label: "200 OK with new body and ETag",
      reply: true,
      caption: "The other branch: if the representation has changed, the answer is 200 OK with the new body and its ETag.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Replace the stored representation",
      caption: "The cache replaces the stored representation. Freshness and validation apply to that stored representation.",
    },
  ],
};

export default spec;
