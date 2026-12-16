/**
 * Replaces the shared-session sequence (concepts.md "Move state outside the
 * application process", "C. Shared sessions → Redis, Memcached, or DynamoDB").
 * Step captions come from that passage and the diagram's own messages.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/08-redis-session",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "App Node B reads the session App Node A stored",
  source: { kind: "mermaid", hash: "69669f597d076d2c", heading: "Move state outside the application process" },
  participants: [
    { id: "u", label: "User" },
    { id: "a", label: "App Node A" },
    { id: "r", label: "Redis" },
    { id: "b", label: "App Node B" },
  ],
  intro:
    "Instead of storing session information inside App A's memory, store it in a shared external system. When the next request reaches App B, it retrieves the same session.",
  steps: [
    { from: "u", to: "a", label: "Login request", caption: "The user logs in, and the login request reaches App Node A." },
    {
      from: "a",
      to: "r",
      label: "Store session abc → user 123",
      caption:
        "App Node A stores the session in Redis, a shared external system, instead of its own memory. Don't assume every cache configuration provides durable session storage.",
    },
    {
      from: "a",
      to: "u",
      label: "Login successful",
      reply: true,
      caption: "Login succeeds, and the user's next request will carry session ID abc.",
    },
    {
      from: "u",
      to: "b",
      label: "Next request with session ID abc",
      caption: "The next request reaches a different node, App Node B, with session ID abc.",
    },
    {
      from: "b",
      to: "r",
      label: "Look up session abc",
      caption: "App Node B looks up session abc in Redis, not in any node's local memory.",
    },
    {
      from: "r",
      to: "b",
      label: "user 123",
      reply: true,
      caption: "Redis returns user 123: App Node B retrieves the same session that App Node A stored.",
    },
    {
      from: "b",
      to: "u",
      label: "Request succeeds",
      reply: true,
      caption: "The request succeeds. Now App A and App B can independently serve the same user.",
    },
  ],
};

export default spec;
