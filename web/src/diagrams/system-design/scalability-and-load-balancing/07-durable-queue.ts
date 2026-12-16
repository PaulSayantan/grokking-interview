/**
 * Replaces the durable-queue worker diagram (concepts.md "Move state outside
 * the application process", "B. In-flight jobs → Message queues"). The dashed
 * edge's label is shortened from "Job becomes available again after failed
 * processing" so it fits the phone gutter.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/07-durable-queue",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A durable queue lets another worker take the job",
  source: { kind: "mermaid", hash: "f7f9ec7356feda3c", heading: "Move state outside the application process" },
  w: 690,
  h: 250,
  nodes: [
    { id: "a", x: 4, y: 4, w: 160, h: 48, lines: ["App Node A"] },
    { id: "q", x: 4, y: 96, w: 160, h: 56, shape: "store", lines: ["SQS / Kafka", "durable message"] },
    { id: "wa", x: 336, y: 100, w: 138, h: 48, lines: ["Worker A"] },
    { id: "f", x: 500, y: 100, w: 186, h: 48, tone: "bad", lines: ["Worker A crashes"] },
    { id: "wb", x: 336, y: 196, w: 138, h: 48, lines: ["Worker B"] },
    { id: "p", x: 500, y: 196, w: 186, h: 48, tone: "ok", lines: ["Worker B processes job"] },
  ],
  edges: [
    { from: "a", to: "q", label: "Publishes job", d: "M84 52 V94", lx: 92, ly: 77, lanchor: "start" },
    { from: "q", to: "wa", d: "M164 124 H334" },
    { from: "q", to: "wb", label: "job available again after failure", dashed: true, d: "M84 152 V220 H334", lx: 209, ly: 214 },
    { from: "wa", to: "f", d: "M474 124 H498" },
    { from: "wb", to: "p", d: "M474 220 H498" },
  ],
  // Phones: one column; the hand-off to Worker B is the one skip edge (right gutter).
  narrow: "stack",
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Job",
      label: "Whole story",
      on: ["a", "q", "wa", "f", "wb", "p"],
      caption:
        "App Node A publishes the job to a durable queue such as SQS or Kafka, so the HTTP request does not wait for it. The queue doesn't guarantee exactly-once execution, so workers should handle duplicate processing safely.",
    },
    {
      id: "crash",
      group: "Job",
      label: "1 Worker A crashes",
      on: ["a", "q", "wa", "f"],
      caption:
        "Worker A receives the job and crashes halfway through processing it. If the job was only stored in Worker A's memory, it could be lost.",
    },
    {
      id: "again",
      group: "Job",
      label: "2 Worker B takes it",
      on: ["q", "wb", "p"],
      caption:
        "With a durable message queue, the job can be made available for another worker to process, subject to the queue's delivery and acknowledgement semantics.",
    },
  ],
};

export default spec;
