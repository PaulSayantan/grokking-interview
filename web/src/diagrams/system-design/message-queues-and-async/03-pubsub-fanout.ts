/**
 * Replaces the pub/sub fan-out flowchart (concepts.md "Queue vs pub-sub vs
 * log-based streaming", the publish-subscribe paragraph). One event fans out
 * to three subscriptions; there are no paths or branches to choose, so it is
 * one static mode. The caption comes from the paragraph before the figure;
 * the retained-log paragraph right after it is left to the page. Phones: the
 * three subscriptions stack to the right of a rail that drops from the topic.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/03-pubsub-fanout",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Pub/sub delivers one event to each matching subscription",
  source: { kind: "mermaid", hash: "2ff960e7bf42ad26", heading: "Queue vs pub-sub vs log-based streaming" },
  w: 584,
  h: 236,
  nodes: [
    { id: "p", x: 162, y: 6, w: 252, h: 44, shape: "pill", lines: ["Order service publishes one event"] },
    { id: "t", x: 226, y: 84, w: 124, h: 52, shape: "store", lines: ["Pub/sub topic"] },
    { id: "s", x: 11, y: 186, w: 162, h: 44, lines: ["Search subscription"] },
    { id: "e", x: 213, y: 186, w: 150, h: 44, lines: ["Email subscription"] },
    { id: "a", x: 403, y: 186, w: 176, h: 44, lines: ["Analytics subscription"] },
  ],
  edges: [
    { from: "p", to: "t", d: "M288 50 V82" },
    { from: "t", to: "s", d: "M226 110 H92 V184" },
    { from: "t", to: "e", d: "M288 136 V184" },
    { from: "t", to: "a", d: "M350 110 H491 V184" },
  ],
  // Phones: the three subscription edges share one rail down the left, then turn right.
  narrow: {
    w: 340,
    h: 352,
    nodes: {
      p: { x: 26, y: 6, w: 252, h: 44 },
      t: { x: 26, y: 80, w: 124, h: 52 },
      s: { x: 96, y: 162, w: 162, h: 44 },
      e: { x: 96, y: 232, w: 150, h: 44 },
      a: { x: 96, y: 302, w: 176, h: 44 },
    },
    edges: [{ d: "M96 50 V78" }, { d: "M60 132 V184 H94" }, { d: "M60 132 V254 H94" }, { d: "M60 132 V324 H94" }],
  },
  modes: [
    {
      id: "fanout",
      label: "Fan-out",
      on: ["p", "t", "s", "e", "a"],
      caption:
        "Search, email, and analytics each need an opportunity to process one OrderPlaced event. Pub/sub distributes the event to each matching subscription and can still share work among workers inside each subscription.",
    },
  ],
};

export default spec;
