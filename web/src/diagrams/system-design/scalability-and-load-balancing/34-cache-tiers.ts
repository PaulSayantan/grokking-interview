/**
 * Replaces the cache-layer chain (concepts.md "Follow a cache hit and a cache
 * miss", second diagram). Each layer's detail line and mode caption quote the
 * paragraph above the diagram on what a hit at that layer saves.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/34-cache-tiers",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Each cache layer saves a different amount of work",
  source: { kind: "mermaid", hash: "7d91e14c235f2a7d", heading: "Follow a cache hit and a cache miss" },
  w: 690,
  h: 456,
  nodes: [
    { id: "browser", x: 4, y: 8, w: 300, h: 56, shape: "store", lines: ["Browser cache", "hit skips the network request"] },
    { id: "cdn", x: 98, y: 104, w: 300, h: 56, shape: "store", lines: ["CDN edge cache", "hit skips the trip to the origin"] },
    {
      id: "proxy",
      x: 192,
      y: 200,
      w: 300,
      h: 56,
      shape: "store",
      lines: ["Origin proxy cache", "hit saves app and database work"],
    },
    { id: "app", x: 286, y: 296, w: 300, h: 56, shape: "store", lines: ["Application cache", "hit can skip a database query"] },
    { id: "db", x: 380, y: 392, w: 300, h: 56, shape: "store", lines: ["Database and its own cache", "its cache can save disk I/O"] },
  ],
  // A staircase: each miss drops one layer further from the user.
  edges: [
    { from: "browser", to: "cdn", label: "No reusable response", fromSide: "b", toSide: "t", ff: 0.6667, tf: 0.3533 },
    { from: "cdn", to: "proxy", label: "No reusable response", fromSide: "b", toSide: "t", ff: 0.6667, tf: 0.3533 },
    { from: "proxy", to: "app", label: "No reusable response", fromSide: "b", toSide: "t", ff: 0.6667, tf: 0.3533 },
    { from: "app", to: "db", label: "No reusable value", fromSide: "b", toSide: "t", ff: 0.6667, tf: 0.3533 },
  ],
  narrow: {
    w: 340,
    h: 452,
    nodes: {
      browser: { x: 26, y: 6, w: 288, h: 56 },
      cdn: { x: 26, y: 102, w: 288, h: 56 },
      proxy: { x: 26, y: 198, w: 288, h: 56 },
      app: { x: 26, y: 294, w: 288, h: 56 },
      db: { x: 26, y: 390, w: 288, h: 56 },
    },
  },
  initial: "db",
  modes: [
    {
      id: "browser",
      group: "Hit at",
      label: "Browser",
      on: ["browser"],
      caption: "A hit in the browser skips the network request.",
    },
    {
      id: "cdn",
      group: "Hit at",
      label: "CDN edge",
      on: ["browser", "cdn"],
      caption:
        "With no reusable response in the browser, the request reaches the CDN edge. A hit there skips the trip to the origin and the work behind it.",
    },
    {
      id: "proxy",
      group: "Hit at",
      label: "Origin proxy",
      on: ["browser", "cdn", "proxy"],
      caption: "A hit at an origin proxy saves application and database work.",
    },
    {
      id: "app",
      group: "Hit at",
      label: "Application",
      on: ["browser", "cdn", "proxy", "app"],
      caption: "An application cache can skip a database query.",
    },
    {
      id: "db",
      group: "Hit at",
      label: "Database",
      on: ["browser", "cdn", "proxy", "app", "db"],
      caption:
        "Each cache layer saves a different amount of work. A request that misses every layer above reaches the database, whose own cache can still save disk I/O.",
    },
  ],
};

export default spec;
