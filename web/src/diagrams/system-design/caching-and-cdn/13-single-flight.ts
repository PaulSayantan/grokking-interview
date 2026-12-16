/**
 * Replaces the single-flight sequence (concepts.md "Single-flight: share one
 * rebuild result"). Narration comes from that subsection: the first request
 * performs the load, others wait and share it, waiters need timeouts, and the
 * local (per-process) scope with the 63-process example.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/13-single-flight",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "Other readers join one in-flight load",
  source: { kind: "mermaid", hash: "80929eda4d5303b7", heading: "Single-flight: share one rebuild result" },
  participants: [
    { id: "r1", label: "First reader" },
    { id: "r2", label: "Other readers" },
    { id: "l", label: "Loader" },
    { id: "d", label: "Database" },
  ],
  intro:
    "Request coalescing, or single-flight, lets the first request perform the load. Concurrent requests for the same key wait and share its result.",
  steps: [
    {
      from: "r1",
      to: "l",
      label: "Request missing key",
      caption: "The first reader requests the missing key. Single-flight lets this first request perform the load.",
    },
    { from: "l", to: "d", label: "Start one load", caption: "The loader starts one load from the database for that key." },
    {
      from: "r2",
      to: "l",
      label: "Request the same key",
      caption: "Other readers request the same key while that load is still in flight.",
    },
    {
      kind: "note",
      over: ["r2", "l"],
      text: "Join the in-flight load",
      caption:
        "They join the in-flight load instead of starting their own. Waiters also need timeouts and a failure policy; otherwise one stalled loader can tie up many requests.",
    },
    { from: "d", to: "l", label: "Result", reply: true, caption: "The database returns one result for the one load." },
    { from: "l", to: "r1", label: "Return result", reply: true, caption: "The loader returns the result to the first reader." },
    {
      from: "l",
      to: "r2",
      label: "Share the same result",
      reply: true,
      caption:
        "The other readers share the same result. Go's singleflight and Caffeine's get(key, mappingFunction) do this within one process, so 63 independent processes can still make roughly 63 loads.",
    },
  ],
};

export default spec;
