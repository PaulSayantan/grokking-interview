/**
 * Replaces the stale-while-revalidate flowchart (concepts.md
 * "Stale-while-revalidate: return the old value while refreshing"). The
 * timeline reads left to right; the grace state forks into its two outcomes,
 * one mode each. Captions come from that subsection. Phones stack the nodes;
 * the failure branch takes the right gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/14-swr-grace",
  topic: "caching-and-cdn",
  family: "flow",
  title: "SWR serves the stale copy while it refreshes",
  source: { kind: "mermaid", hash: "66170703d45a30da", heading: "Stale-while-revalidate: return the old value while refreshing" },
  w: 680,
  h: 180,
  nodes: [
    { id: "fresh", x: 4, y: 8, w: 150, h: 56, lines: ["Fresh", "serve cached value"] },
    { id: "expired", x: 190, y: 14, w: 156, h: 44, lines: ["Normal TTL expires"] },
    { id: "grace", x: 382, y: 8, w: 190, h: 56, tone: "warn", lines: ["SWR grace", "serve stale and refresh"] },
    { id: "new", x: 545, y: 124, w: 130, h: 44, tone: "ok", lines: ["New fresh value"] },
    { id: "policy", x: 190, y: 118, w: 180, h: 56, tone: "bad", lines: ["Wait, fail, or apply", "another explicit policy"] },
  ],
  edges: [
    { from: "fresh", to: "expired" },
    { from: "expired", to: "grace" },
    // The two outcomes leave Grace's underside 38 px apart and fork right and left.
    { from: "grace", to: "new", label: "Refresh succeeds", d: "M496 64 V92 H610 V122", lx: 553, ly: 86 },
    { from: "grace", to: "policy", label: "Grace ends without success", d: "M458 64 V92 H280 V116", lx: 369, ly: 86 },
  ],
  // Phones: one column in node order; the failure branch skips "New fresh value" through the right gutter.
  narrow: "stack",
  initial: "ok",
  modes: [
    {
      id: "ok",
      group: "Outcome",
      label: "Refresh succeeds",
      on: ["fresh", "expired", "grace", "new"],
      caption:
        "During a defined grace period, an expired copy is served while a background task refreshes it, so users usually get a fast answer instead of waiting for the load. Coalesce that refresh too, or every stale hit may start another task.",
    },
    {
      id: "fail",
      group: "Outcome",
      label: "Grace ends",
      on: ["fresh", "expired", "grace", "policy"],
      caption:
        "SWR intentionally spends freshness to save latency and backend load, so use it only where the product allows the extra stale interval. If the grace period ends without a successful refresh, wait, fail, or apply another explicit policy.",
    },
  ],
};

export default spec;
