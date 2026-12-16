/**
 * Replaces the versioned-URL flowchart (concepts.md "Telling caches what to
 * keep: HTTP headers and purges", "Versioned URLs: deploy new bytes under a
 * new name"). The new URL's chain runs across the top; the old URL's chain
 * sits under the new URL's last two steps so new and old read side by side.
 * The two file names are the subsection's own example. Captions come from
 * that subsection.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/20-versioned-urls",
  topic: "caching-and-cdn",
  family: "flow",
  title: "A new content hash puts new bytes at a new URL",
  source: { kind: "mermaid", hash: "0ca9705b600e3719", heading: "Telling caches what to keep: HTTP headers and purges" },
  w: 688,
  h: 192,
  nodes: [
    { id: "deploy", x: 4, y: 16, w: 90, h: 56, shape: "pill", lines: ["Deploy", "new HTML"] },
    { id: "html", x: 124, y: 8, w: 170, h: 72, lines: ["HTML references", "a new content hash", "/static/app.a1b2c3.js"] },
    { id: "url", x: 324, y: 16, w: 170, h: 56, lines: ["Browser requests", "the new JavaScript URL"] },
    { id: "miss", x: 524, y: 16, w: 160, h: 56, tone: "ok", lines: ["New URL is fetched", "and cached"] },
    { id: "old", x: 324, y: 114, w: 170, h: 72, lines: ["Old URL remains", "unchanged", "/static/app.9f3a1c.js"] },
    { id: "age", x: 524, y: 122, w: 160, h: 56, lines: ["Old copies expire", "or are evicted later"] },
  ],
  edges: [
    { from: "deploy", to: "html" },
    { from: "html", to: "url" },
    { from: "url", to: "miss" },
    { from: "old", to: "age" },
  ],
  // Phones: both chains in one column; a wider gap separates the old URL's chain.
  narrow: {
    w: 340,
    h: 520,
    nodes: {
      deploy: { x: 120, y: 6, w: 100, h: 56 },
      html: { x: 85, y: 86, w: 170, h: 72 },
      url: { x: 85, y: 182, w: 170, h: 56 },
      miss: { x: 90, y: 262, w: 160, h: 56 },
      old: { x: 85, y: 362, w: 170, h: 72 },
      age: { x: 90, y: 458, w: 160, h: 56 },
    },
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Follow",
      label: "Both URLs",
      on: ["deploy", "html", "url", "miss", "old", "age"],
      caption: "The deploy does not delete old bytes. It changes which URL new page loads request.",
    },
    {
      id: "new",
      group: "Follow",
      label: "New URL",
      on: ["deploy", "html", "url", "miss"],
      caption:
        "New HTML references /static/app.a1b2c3.js instead of /static/app.9f3a1c.js, so the browser requests, fetches, and caches the new URL. That HTML needs a short lifetime or revalidation, often no-cache, or the browser may keep requesting old asset URLs.",
    },
    {
      id: "old",
      group: "Follow",
      label: "Old URL",
      on: ["old", "age"],
      caption:
        "The old URL's copies are left to expire or be evicted later, which avoids a fleet-wide purge for JS, CSS, and suitably versioned images. Keep old assets available long enough for existing pages and deployments that still reference them.",
    },
  ],
};

export default spec;
