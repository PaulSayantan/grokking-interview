/**
 * Replaces the hybrid fan-out decision (concepts.md "The celebrity problem in
 * feeds"). "Ordinary accounts" / "celebrity accounts" come from the section's
 * "push for ordinary accounts and pull for celebrity accounts"; the 100 M
 * follower figure is the section's own. One mode per branch. The trade-off
 * paragraph right after the figure is left to the page. Phones: the No branch
 * drops straight down, the Yes branch takes the right side, both meet at the
 * feed read.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/36-celebrity-fanout",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Push for ordinary accounts, pull for celebrities",
  source: { kind: "mermaid", hash: "c989d8aeeb074c69", heading: "The celebrity problem in feeds" },
  w: 480,
  h: 344,
  nodes: [
    { id: "post", x: 190, y: 6, w: 100, h: 44, shape: "pill", lines: ["New post"] },
    { id: "popular", x: 140, y: 76, w: 200, h: 52, shape: "decision", lines: ["Extreme follower fan-out?"] },
    { id: "push", x: 4, y: 170, w: 174, h: 72, lines: ["Push entries", "into follower feeds", "ordinary accounts"] },
    { id: "store", x: 302, y: 170, w: 174, h: 72, lines: ["Store once", "for read-time retrieval", "celebrity accounts"] },
    { id: "read", x: 160, y: 282, w: 160, h: 56, lines: ["Feed read merges", "the relevant sources"] },
  ],
  edges: [
    { from: "post", to: "popular" },
    { from: "popular", to: "push", label: "No", d: "M140 102 H91 V168", lx: 116, ly: 96 },
    { from: "popular", to: "store", label: "Yes", d: "M340 102 H389 V168", lx: 364, ly: 96 },
    { from: "push", to: "read", d: "M91 242 V310 H158" },
    { from: "store", to: "read", d: "M389 242 V310 H322" },
  ],
  narrow: {
    w: 340,
    h: 442,
    nodes: {
      post: { x: 120, y: 6, w: 100, h: 44 },
      popular: { x: 70, y: 76, w: 200, h: 52 },
      push: { x: 26, y: 170, w: 174, h: 72 },
      store: { x: 140, y: 268, w: 174, h: 72 },
      read: { x: 90, y: 380, w: 160, h: 56 },
    },
    edges: [
      { d: "M170 50 V74" },
      { d: "M100 128 V168", lx: 107, ly: 152, lanchor: "start" },
      { d: "M270 102 H290 V266", lx: 296, ly: 190, lanchor: "start" },
      { d: "M112 242 V378" },
      { d: "M228 340 V378" },
    ],
  },
  initial: "hybrid",
  modes: [
    {
      id: "hybrid",
      group: "Account",
      label: "Hybrid fan-out",
      on: ["post", "popular", "push", "store", "read"],
      caption:
        "Hybrid fan-out uses push for ordinary accounts and pull for celebrity accounts. One celebrity post is a fan-out problem even if each individual feed key is well distributed.",
    },
    {
      id: "push",
      group: "Account",
      label: "Ordinary account",
      on: ["post", "popular", "push", "read"],
      caption: "Fan-out-on-write copies a post into followers' feed entries. Normal posts are pre-inserted into follower feeds.",
    },
    {
      id: "pull",
      group: "Account",
      label: "Celebrity",
      on: ["post", "popular", "store", "read"],
      caption:
        "With 100 M followers, fan-out-on-write would turn one celebrity post into 100 M feed writes. Instead, celebrity posts are stored separately and merged during feed reads.",
    },
  ],
};

export default spec;
