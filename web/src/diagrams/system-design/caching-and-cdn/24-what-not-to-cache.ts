/**
 * Replaces the "what not to cache" decision flowchart (concepts.md "What not
 * to cache"). A decision ladder: Yes continues down, each No exits right.
 * One mode per outcome; captions come from the section's three questions and
 * its three "When ..." subsections. Phones: each No outcome sits under its
 * question, offset right, while the Yes rail runs down the left.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/24-what-not-to-cache",
  topic: "caching-and-cdn",
  family: "flow",
  title: "Three questions before caching",
  source: { kind: "mermaid", hash: "0dc9b2e7355f60fa", heading: "What not to cache" },
  w: 444,
  h: 424,
  nodes: [
    { id: "data", x: 25, y: 6, w: 140, h: 44, shape: "pill", lines: ["Candidate data"] },
    { id: "fresh", x: 10, y: 80, w: 170, h: 52, shape: "decision", lines: ["Staleness allowed?"] },
    { id: "truth", x: 240, y: 84, w: 200, h: 44, lines: ["Use an authoritative path"] },
    { id: "safe", x: 10, y: 178, w: 170, h: 52, shape: "decision", lines: ["Safe at this layer?"] },
    { id: "scope", x: 240, y: 176, w: 150, h: 56, lines: ["Use a safer layer", "or skip caching"] },
    { id: "reuse", x: 10, y: 276, w: 170, h: 52, shape: "decision", lines: ["Enough reuse?"] },
    { id: "skip", x: 240, y: 280, w: 130, h: 44, lines: ["Skip the cache"] },
    { id: "design", x: 5, y: 374, w: 180, h: 44, tone: "ok", lines: ["Define the cache policy"] },
  ],
  edges: [
    { from: "data", to: "fresh" },
    { from: "fresh", to: "truth", label: "No" },
    { from: "fresh", to: "safe", label: "Yes" },
    { from: "safe", to: "scope", label: "No" },
    { from: "safe", to: "reuse", label: "Yes" },
    { from: "reuse", to: "skip", label: "No" },
    { from: "reuse", to: "design", label: "Yes" },
  ],
  narrow: {
    w: 340,
    h: 570,
    nodes: {
      data: { x: 26, y: 6, w: 140, h: 44 },
      fresh: { x: 26, y: 76, w: 170, h: 52 },
      truth: { x: 110, y: 150, w: 204, h: 44 },
      safe: { x: 26, y: 220, w: 170, h: 52 },
      scope: { x: 164, y: 294, w: 150, h: 56 },
      reuse: { x: 26, y: 376, w: 170, h: 52 },
      skip: { x: 184, y: 450, w: 130, h: 44 },
      design: { x: 26, y: 520, w: 180, h: 44 },
    },
    edges: [
      { d: "M96 50 V74" },
      { d: "M196 102 H262 V148", lx: 229, ly: 96 },
      { d: "M60 128 V218", lx: 67, ly: 177, lanchor: "start" },
      { d: "M196 246 H239 V292", lx: 217, ly: 240 },
      { d: "M60 272 V374", lx: 67, ly: 327, lanchor: "start" },
      { d: "M196 402 H249 V448", lx: 222, ly: 396 },
      { d: "M60 428 V518", lx: 67, ly: 477, lanchor: "start" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Answer",
      label: "Questions",
      on: ["data", "fresh", "truth", "safe", "scope", "reuse", "skip", "design"],
      caption:
        "A cache is useful only when reusing the answer is both safe and worthwhile. Before choosing Redis or a CDN, ask whether an older answer is acceptable, whether this copy can be safely stored and shared at this layer, and whether anyone is likely to reuse it.",
    },
    {
      id: "authority",
      group: "Answer",
      label: "No staleness",
      on: ["data", "fresh", "truth"],
      caption:
        "An old balance must not authorize a withdrawal, and a revoked permission must not continue authorizing access. Distinguish display from authority: the transaction that moves money must check authoritative state.",
    },
    {
      id: "layer",
      group: "Answer",
      label: "Unsafe here",
      on: ["data", "fresh", "safe", "scope"],
      caption:
        "If a CDN keys /account only by URL, it might store Alice's response and send it to Bob; a shorter TTL merely shortens the leak. Authenticated, secret, or per-user responses need explicit controls such as private or no-store.",
    },
    {
      id: "reuse",
      group: "Answer",
      label: "Little reuse",
      on: ["data", "fresh", "safe", "reuse", "skip"],
      caption:
        "A one-off report, a unique per-request payload, or a search query with enormous cardinality may have a hit ratio near zero. You then pay for memory, cache writes, invalidation, and operations without avoiding much backend work.",
    },
    {
      id: "cache",
      group: "Answer",
      label: "All yes",
      on: ["data", "fresh", "safe", "reuse", "design"],
      caption: "Staleness is allowed, the copy is safe at this layer, and there is enough reuse, so define the cache policy.",
    },
  ],
};

export default spec;
