/**
 * Replaces the retained-partition flowchart (concepts.md "Queue vs pub-sub vs
 * log-based streaming", the log-based stream paragraphs). The partition is the
 * source's subgraph: offsets 1 to 5 in stored order. The two consumer groups
 * sit under the offsets they resume at, with the source's dashed edges. Modes
 * take each group's position; captions use the two paragraphs before the
 * figure. The classic-consumer-group paragraph right after it is left to the
 * page. Phones: the offsets run down a column inside the partition; the groups
 * sit below it and reach up the left and right channels.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/04-log-offsets",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Each consumer group resumes the same partition at its own offset",
  source: { kind: "mermaid", hash: "685f6d1fdab92e8b", heading: "Queue vs pub-sub vs log-based streaming" },
  w: 652,
  h: 186,
  groups: [{ id: "part", x: 4, y: 4, w: 604, h: 88, label: "One partition with seven-day retention" }],
  nodes: [
    { id: "o1", x: 30, y: 34, w: 88, h: 44, lines: ["Offset 1"] },
    { id: "o2", x: 146, y: 34, w: 88, h: 44, lines: ["Offset 2"] },
    { id: "o3", x: 262, y: 34, w: 88, h: 44, lines: ["Offset 3"] },
    { id: "o4", x: 378, y: 34, w: 88, h: 44, lines: ["Offset 4"] },
    { id: "o5", x: 494, y: 34, w: 88, h: 44, lines: ["Offset 5"] },
    { id: "a", x: 88, y: 136, w: 204, h: 44, lines: ["Search group resumes at 2"] },
    { id: "b", x: 428, y: 136, w: 220, h: 44, lines: ["Analytics group resumes at 5"] },
  ],
  edges: [
    { from: "o1", to: "o2", d: "M118 56 H144" },
    { from: "o2", to: "o3", d: "M234 56 H260" },
    { from: "o3", to: "o4", d: "M350 56 H376" },
    { from: "o4", to: "o5", d: "M466 56 H492" },
    { from: "a", to: "o2", dashed: true, d: "M190 136 V80" },
    { from: "b", to: "o5", dashed: true, d: "M538 136 V80" },
  ],
  narrow: {
    w: 340,
    h: 500,
    groups: [{ id: "part", x: 26, y: 4, w: 288, h: 352, label: "One partition with seven-day retention" }],
    nodes: {
      o1: { x: 124, y: 34, w: 88, h: 44 },
      o2: { x: 124, y: 100, w: 88, h: 44 },
      o3: { x: 124, y: 166, w: 88, h: 44 },
      o4: { x: 124, y: 232, w: 88, h: 44 },
      o5: { x: 124, y: 298, w: 88, h: 44 },
      a: { x: 26, y: 384, w: 204, h: 44 },
      b: { x: 26, y: 450, w: 220, h: 44 },
    },
    edges: [
      { d: "M168 78 V98" },
      { d: "M168 144 V164" },
      { d: "M168 210 V230" },
      { d: "M168 276 V296" },
      { d: "M60 384 V122 H122" },
      { d: "M246 472 H280 V320 H214" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Group",
      label: "Both groups",
      on: ["o1", "o2", "o3", "o4", "o5", "a", "b"],
      caption:
        "A log-based stream retains records for a configured period or size independently of who has read them. A consumer group reads each partition at its own rate, and an offset identifies a record's position.",
    },
    {
      id: "search",
      group: "Group",
      label: "Search group",
      on: ["o2", "o3", "o4", "o5", "a"],
      caption:
        "In Kafka, the committed group offset records the next position to resume from. The search group resumes at 2, so offsets 2 to 5 are still ahead of it.",
    },
    {
      id: "analytics",
      group: "Group",
      label: "Analytics group",
      on: ["o5", "b"],
      caption:
        "The analytics group resumes at 5 in the same partition. Moving the position backward lets a group replay records that are still retained.",
    },
  ],
};

export default spec;
