/**
 * Replaces the stampede feedback loop (concepts.md "Cache stampede,
 * thundering herd, and mitigations"). The loop is drawn as a closed cycle so
 * the retry edge reads as feeding the misses; phones stack it and the retry
 * edge takes the left gutter. The 1,000 reads/s and 200 ms rebuild are the
 * section's own example values.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "caching-and-cdn/12-stampede-loop",
  topic: "caching-and-cdn",
  family: "flow",
  title: "A stampede: timeouts and retries feed the misses",
  source: { kind: "mermaid", hash: "680a2fba41a26d61", heading: "Cache stampede, thundering herd, and mitigations" },
  w: 406,
  h: 234,
  nodes: [
    { id: "expire", x: 14, y: 6, w: 160, h: 44, shape: "pill", lines: ["Popular key expires"] },
    { id: "miss", x: 29, y: 80, w: 130, h: 56, tone: "warn", lines: ["Many requests", "miss together"] },
    { id: "work", x: 226, y: 80, w: 176, h: 56, lines: ["Each starts the same", "database query"] },
    { id: "slow", x: 234, y: 180, w: 160, h: 48, tone: "bad", lines: ["Database slows down"] },
    { id: "retry", x: 4, y: 180, w: 180, h: 48, tone: "warn", lines: ["Timeouts cause retries"] },
  ],
  edges: [
    { from: "expire", to: "miss" },
    { from: "miss", to: "work" },
    { from: "work", to: "slow" },
    { from: "slow", to: "retry" },
    { from: "retry", to: "miss" },
  ],
  narrow: "stack",
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Walk",
      label: "All",
      on: ["expire", "miss", "work", "slow", "retry"],
      caption:
        "This is a cache stampede, also called a thundering herd or dogpile effect. It can happen after expiry, eviction, a cache restart, or a cache failure.",
    },
    {
      id: "herd",
      group: "Walk",
      label: "Key expires",
      on: ["expire", "miss", "work"],
      caption:
        "Suppose a popular key receives 1,000 reads per second and takes 200 ms to rebuild. Before the first rebuild finishes, about 1,000 × 0.2 = 200 requests arrive, and without coordination all 200 can start the same expensive work.",
    },
    {
      id: "loop",
      group: "Walk",
      label: "Feedback loop",
      on: ["miss", "work", "slow", "retry"],
      caption:
        "Slower recomputation means more requests arrive before it completes, and retries then add still more load. A cache failure can become a database failure and then a service outage.",
    },
  ],
};

export default spec;
