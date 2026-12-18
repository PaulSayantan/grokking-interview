/**
 * New figure for "Delivery semantics: at-most-once, at-least-once,
 * exactly-once": the section's invoice job with a crash between its two steps
 * (acknowledge first loses it; commit first can repeat it; a stable job ID at
 * the sink applies it once), and the SQS visibility timeout (30 s default
 * against a 45 s job, or extended with ChangeMessageVisibility).
 */
import type { AckSim } from "../../schema";

const spec: AckSim = {
  id: "message-queues-and-async/new-ack",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "ack",
  title: "When should the worker acknowledge?",
  source: { kind: "new", heading: "Delivery semantics: at-most-once, at-least-once, exactly-once", placement: "end-of-section" },
  orders: [
    {
      id: "ack-first",
      label: "Acknowledge first",
      caption: "With at-most-once, the operation may be skipped but is never attempted twice. Committing a Kafka offset before processing uses that trade-off on the consumer side.",
    },
    {
      id: "commit-first",
      label: "Commit first",
      caption: "With at-least-once, a worker may commit the result and crash before its acknowledgment reaches the broker. The next worker can repeat the task, so the effect must be duplicate-safe.",
    },
    {
      id: "idempotent",
      label: "Commit with a stable ID",
      caption: "Effectively-once at a sink: the consumer can receive repeated messages but apply one business effect, because the sink recognizes stable operation IDs.",
    },
  ],
  timeout0: 30,
  job0: 45,
  maxJob: 120,
  captions: {
    overlap: "A received message is hidden for the visibility timeout, which defaults to 30 seconds. If a worker takes longer, a second worker may receive it while the first is still running.",
    fits: "Set the timeout using measured processing times and add room for deletion. A timeout that is too long also delays retry after a crash.",
    extend: "Extend the timeout while working with ChangeMessageVisibility. The maximum is 12 hours from the receive request.",
  },
  note: "The invoice job, the 30-second default and the 45-second job are the section's examples; the slider ranges are illustrative.",
};

export default spec;
