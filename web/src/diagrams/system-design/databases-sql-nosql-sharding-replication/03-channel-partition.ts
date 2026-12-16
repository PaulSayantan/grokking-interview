/**
 * Replaces the chat-partition access-path flowchart (concepts.md "Model a known
 * access path directly"). A static chain: one query, one route, one partition.
 * The caption quotes the section's partition-key / clustering-order block. The
 * partition is the store the figure is about; phones stack the chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/03-channel-partition",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "Group messages by channel, order them by time",
  source: { kind: "mermaid", hash: "1589960ec9bd8665", heading: "Model a known access path directly" },
  w: 678,
  h: 68,
  nodes: [
    { id: "query", x: 4, y: 6, w: 160, h: 56, shape: "pill", lines: ["Latest 50 messages", "for channel 42"] },
    { id: "route", x: 190, y: 6, w: 100, h: 56, lines: ["Route by", "channel_id"] },
    { id: "part", x: 316, y: 4, w: 186, h: 60, shape: "store", lines: ["Channel 42 partition", "messages ordered by time"] },
    { id: "result", x: 528, y: 6, w: 146, h: 56, lines: ["Read the relevant", "ordered slice"] },
  ],
  edges: [
    { from: "query", to: "route" },
    { from: "route", to: "part" },
    { from: "part", to: "result" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "read",
      label: "Read",
      on: ["query", "route", "part", "result"],
      caption:
        "For the chat query, channel_id is the partition key and message_time is the sort or clustering order. The read is the latest 50 messages for one channel.",
    },
  ],
};

export default spec;
