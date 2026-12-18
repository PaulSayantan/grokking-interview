/**
 * Replaces the schema rollout chain (concepts.md "Schema evolution and
 * message contracts"). One path, so one mode and a neutral static figure. The
 * retained events are the log the rollout is about, so they are the store.
 * The caption uses the "Backward" row of the compatibility table and the
 * units-change paragraph; the Avro / Protobuf paragraph right after the figure
 * is left to the page. Long labels are a title plus their own detail; the text
 * version keeps the source wording. Phones stack the chain.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "message-queues-and-async/18-schema-rollout",
  topic: "message-queues-and-async",
  family: "flow",
  title: "Deploy readers before the new producer schema, then replay",
  source: { kind: "mermaid", hash: "1a7f34629a634746", heading: "Schema evolution and message contracts" },
  w: 292,
  h: 362,
  nodes: [
    { id: "o", x: 6, y: 6, w: 280, h: 48, shape: "store", lines: ["Retained events use schema v1 and v2"] },
    { id: "d", x: 18, y: 80, w: 256, h: 56, lines: ["Deploy readers", "that understand old and new records"] },
    { id: "p", x: 28, y: 162, w: 236, h: 44, lines: ["Enable the new producer schema"] },
    { id: "r", x: 4, y: 232, w: 284, h: 44, lines: ["Replay old offsets with the new reader"] },
    { id: "v", x: 18, y: 302, w: 256, h: 56, lines: ["Validate the replay", "decoded values and business meaning"] },
  ],
  edges: [
    { from: "o", to: "d", d: "M146 54 V78" },
    { from: "d", to: "p", d: "M146 136 V160" },
    { from: "p", to: "r", d: "M146 206 V230" },
    { from: "r", to: "v", d: "M146 276 V300" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "rollout",
      label: "Rollout",
      on: ["o", "d", "p", "r", "v"],
      caption:
        "Upgrade consumers before producing records old consumers cannot read. A registry can check structure, but it may not detect that a producer changed dollars to cents while retaining the same integer field.",
    },
  ],
  text: [
    "Retained events use schema v1 and v2 → Deploy readers that understand old and new records",
    "Deploy readers that understand old and new records → Enable the new producer schema",
    "Enable the new producer schema → Replay old offsets with the new reader",
    "Replay old offsets with the new reader → Validate decoded values and business meaning",
  ],
};

export default spec;
