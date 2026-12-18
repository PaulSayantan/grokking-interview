/**
 * New figure for "Little's Law and why a busy queue explodes": L = λ × W
 * (2,000 × 0.25 = 500), the M/M/1 wait for a worker capable of 100 messages/s
 * (10 ms at 50%, 190 ms at 95%), and a 60,000-message backlog draining at
 * 2,500/s while 2,000/s arrive (120 s).
 */
import type { QueueSim } from "../../schema";

const spec: QueueSim = {
  id: "message-queues-and-async/new-queue",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "queue",
  title: "How full can the queue get?",
  source: { kind: "new", heading: "Little's Law and why a busy queue explodes", placement: "end-of-section" },
  little: { throughput: 2000, seconds: 0.25 },
  mm1: { mu: 100, rho0: 0.5 },
  backlog: { size: 60000, completion: 2500, arrival: 2000 },
  captions: {
    little: "Little's Law relates average count, throughput and time in the system. Plugging a p99 duration into it does not compute a p99 in-flight count.",
    wait: "As utilization nears 100%, one late job has less spare capacity behind it. The comparison holds the worker's service rate fixed.",
    drain: "With spare capacity the backlog drains at completions minus arrivals, as long as the work stays balanced.",
    never: "Add service capacity, remove avoidable work, or shed load before retention or the latency target is breached.",
  },
  note: "2,000 messages/s at 0.25 s, the 100 messages/s worker, and the 60,000 backlog at 2,500/s against 2,000/s are the section's examples; the slider ranges are illustrative.",
};

export default spec;
