/**
 * New figure for "Batch vs stream processing", landing after its "Count events
 * that arrive out of order" subsection: the section's click at 12:04:50
 * arriving at 12:05:20, a five-minute tumbling window, and a watermark of the
 * latest event time seen minus a delay. With 30 s the window publishes when
 * the 12:05:30 click arrives (watermark 12:05:00); with 0 or 10 s the 12:04:50
 * click arrives late. Clicks other than those two are illustrative.
 */
import type { WindowsSim } from "../../schema";

const spec: WindowsSim = {
  id: "message-queues-and-async/new-windows",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "windows",
  title: "When can the 12:00 window publish?",
  source: { kind: "new", heading: "Batch vs stream processing", placement: "end-of-section" },
  size: 300,
  clicks: [
    { id: "A", event: 190, arrival: 191 },
    { id: "B", event: 270, arrival: 271 },
    { id: "C", event: 305, arrival: 306 },
    { id: "D", event: 312, arrival: 313 },
    { id: "E", event: 290, arrival: 320 },
    { id: "F", event: 330, arrival: 331 },
    { id: "G", event: 345, arrival: 346 },
  ],
  focus: "E",
  delays: [0, 10, 20, 30, 60],
  delay0: 30,
  captions: {
    ontime: "A window can publish when the watermark passes its end. Waiting longer can improve completeness and adds delay.",
    late: "The click happened inside the window but arrived after the watermark passed its end. Apply the late-event policy: correct, route aside, or drop.",
    pending: "Waiting longer can improve completeness and adds delay. Here the watermark has not passed 12:05:00, so the window cannot publish yet.",
  },
  note: "The 12:04:50 click arriving at 12:05:20 and the watermark of latest event time minus 30 s are the section's example. The other clicks are illustrative, in a simplified single-input stream.",
};

export default spec;
