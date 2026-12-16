/**
 * Replaces the CDN hit-and-miss sequence (concepts.md "Follow a cache hit and
 * a cache miss"). Step captions come from that section's first paragraph and
 * the "Caching and CDNs to reduce load" introduction.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/33-cdn-hit-miss",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "One miss fills the edge; the next viewer gets a hit",
  source: { kind: "mermaid", hash: "4e50d76c5a32a6fd", heading: "Follow a cache hit and a cache miss" },
  participants: [
    { id: "a", label: "Viewer A" },
    { id: "e", label: "CDN edge" },
    { id: "o", label: "Origin" },
    { id: "b", label: "Viewer B" },
  ],
  intro:
    "Many viewers request the same video segment. A CDN can fetch that segment from the origin, store a copy near viewers, and serve it many times.",
  steps: [
    {
      from: "a",
      to: "e",
      label: "Request segment 42",
      caption: "On the first request for a segment at an edge, the CDN checks its cache.",
    },
    {
      from: "e",
      to: "o",
      label: "Cache miss, fetch segment 42",
      caption: "The edge has no reusable copy, so the request is a cache miss. The CDN fetches the segment from the origin.",
    },
    { from: "o", to: "e", label: "Segment 42", reply: true, caption: "The origin returns segment 42 to the edge." },
    {
      kind: "self",
      at: "e",
      label: "Store the cacheable response",
      caption: "The CDN stores the segment if the response is cacheable.",
    },
    { from: "e", to: "a", label: "Segment 42", reply: true, caption: "The edge returns segment 42 to Viewer A." },
    {
      from: "b",
      to: "e",
      label: "Request segment 42",
      caption: "Viewer B requests the same segment while the stored copy is still fresh and reusable.",
    },
    {
      from: "e",
      to: "b",
      label: "Cache hit, return stored segment",
      reply: true,
      caption: "A later request for the same fresh, reusable copy is a cache hit. That request ends at the edge.",
    },
  ],
};

export default spec;
