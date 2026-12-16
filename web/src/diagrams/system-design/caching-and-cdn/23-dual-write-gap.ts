/**
 * Replaces the dual-write flowchart (concepts.md "Dual writes leave a crash
 * gap"). The commit forks into the two paths the diagram contrasts: the
 * in-process invalidation a crash can skip, and the committed log a CDC
 * consumer can retry from. Captions come from that subsection.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/23-dual-write-gap",
  topic: "caching-and-cdn",
  family: "flow",
  title: "A crash after the commit can skip the invalidation",
  source: { kind: "mermaid", hash: "bcf41948a68702ab", heading: "Dual writes leave a crash gap" },
  w: 528,
  h: 158,
  nodes: [
    { id: "commit", x: 4, y: 52, w: 140, h: 56, shape: "store", lines: ["Database commit", "succeeds"] },
    { id: "gap", x: 204, y: 8, w: 110, h: 56, tone: "bad", lines: ["Process may", "crash here"] },
    { id: "del", x: 374, y: 8, w: 150, h: 56, tone: "warn", lines: ["Cache invalidation", "is attempted"] },
    { id: "log", x: 184, y: 96, w: 150, h: 56, shape: "store", lines: ["Committed log", "records the change"] },
    { id: "cdc", x: 374, y: 96, w: 150, h: 56, tone: "ok", lines: ["CDC consumer can", "retry invalidation"] },
  ],
  edges: [
    { from: "commit", to: "gap", d: "M144 66 H164 V36 H202" },
    { from: "gap", to: "del" },
    { from: "commit", to: "log", d: "M144 94 H164 V124 H182" },
    { from: "log", to: "cdc" },
  ],
  // Phones: the commit on top, the crash path down the left and the change stream down the right.
  narrow: {
    w: 340,
    h: 248,
    nodes: {
      commit: { x: 100, y: 6, w: 140, h: 56 },
      gap: { x: 30, y: 104, w: 110, h: 56 },
      del: { x: 10, y: 186, w: 150, h: 56 },
      log: { x: 180, y: 104, w: 150, h: 56 },
      cdc: { x: 180, y: 186, w: 150, h: 56 },
    },
    edges: [{ d: "M135 62 V83 H85 V102" }, { d: "M85 160 V184" }, { d: "M205 62 V83 H255 V102" }, { d: "M255 160 V184" }],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Both paths",
      on: ["commit", "gap", "del", "log", "cdc"],
      caption: "Writing the database and then the cache is a dual write. The two independent operations are not atomic.",
    },
    {
      id: "gap",
      group: "Follow",
      label: "Crash gap",
      on: ["commit", "gap", "del"],
      caption: "Database-first invalidation keeps one clear source of truth, but a crash can still skip the delete.",
    },
    {
      id: "cdc",
      group: "Follow",
      label: "Change stream",
      on: ["commit", "log", "cdc"],
      caption:
        "A durable change stream makes the invalidation recoverable; consumers need retries, idempotency, ordering within the relevant scope, and monitoring of lag. CDC does not automatically eliminate stale refills, replica lag, or stale L1 copies.",
    },
  ],
};

export default spec;
