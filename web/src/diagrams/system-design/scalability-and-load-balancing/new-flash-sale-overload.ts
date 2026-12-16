/**
 * New figure after the flash-sale paragraph that opens "Backpressure and load
 * shedding": the backlog when the fleet accepts everything, versus admission
 * control. 2,000 / 6,000 RPS, 90 s and 360,000 are the section's numbers.
 */
import type { OverloadSim } from "../../schema";

const spec: OverloadSim = {
  id: "scalability-and-load-balancing/new-flash-sale-overload",
  topic: "scalability-and-load-balancing",
  family: "sim",
  sim: "overload",
  title: "A flash sale: 6,000 RPS into a 2,000 RPS fleet",
  source: { kind: "new", heading: "Backpressure and load shedding", placement: "after-heading" },
  capacity: 2000,
  arrivals: 6000,
  warmup: 90,
  captions: {
    accept:
      "If the fleet keeps completing 2,000 RPS and accepts everything, arrivals add 4,000 requests per second to the queue: 360,000 extra requests after 90 seconds if none are rejected or abandoned.",
    shed: "An edge admission control gate lets roughly 2,000 RPS reach the fleet and rejects the excess, with 429 for a rate limit or 503 for temporary overload, so accepted work can still finish.",
  },
  note: "The section's example. Real queues also lose work to client timeouts, and some clients retry, which adds arrivals; servers may finish requests clients have already abandoned.",
};

export default spec;
