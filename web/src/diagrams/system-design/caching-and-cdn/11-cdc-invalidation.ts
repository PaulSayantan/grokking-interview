/**
 * Replaces the CDC pipeline chain (concepts.md "CDC: let the committed
 * database log drive changes"). One path, so one mode: a static figure in two
 * rows joined through the channel, stacked on phones. The caption quotes the
 * section's coverage and lag sentences, with the prose's "often" qualifier.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/11-cdc-invalidation",
  topic: "caching-and-cdn",
  family: "flow",
  title: "The committed database log drives cache changes",
  source: { kind: "mermaid", hash: "99d6379e1adf1002", heading: "CDC: let the committed database log drive changes" },
  w: 590,
  h: 162,
  nodes: [
    { id: "services", x: 4, y: 10, w: 206, h: 48, shape: "pill", lines: ["Services, jobs, and scripts"] },
    { id: "db", x: 246, y: 8, w: 140, h: 52, shape: "store", lines: ["Database commits"] },
    { id: "log", x: 422, y: 8, w: 164, h: 52, shape: "store", lines: ["Committed change log"] },
    { id: "cdc", x: 4, y: 104, w: 192, h: 48, lines: ["CDC connector or stream"] },
    { id: "consumer", x: 232, y: 100, w: 150, h: 56, lines: ["Map changed rows", "to cache keys"] },
    { id: "cache", x: 418, y: 100, w: 150, h: 56, lines: ["Delete or refresh", "affected entries"] },
  ],
  edges: [
    { from: "services", to: "db" },
    { from: "db", to: "log" },
    // The log's stream drops through the channel to the start of the second row.
    { from: "log", to: "cdc", d: "M504 60 V80 H100 V102" },
    { from: "cdc", to: "consumer" },
    { from: "consumer", to: "cache" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "cdc",
      label: "CDC",
      on: ["services", "db", "log", "cdc", "consumer", "cache"],
      caption:
        "CDC sees committed changes from out-of-band scripts as well as application services, so not every writer has to call the cache correctly. The stream has lag, often tens of milliseconds to seconds in a healthy pipeline, and potentially longer during failures.",
    },
  ],
};

export default spec;
