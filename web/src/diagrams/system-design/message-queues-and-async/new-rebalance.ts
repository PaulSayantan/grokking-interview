/**
 * New figure for "Rebalance protocols, storms and mitigation", after both
 * subsections: the section's six-member group with 48 partitions losing one
 * member (eager revokes all 48; cooperative and KIP-848 move only its 8, so
 * the survivors end with 2 × 9 + 3 × 10; static membership keeps or idles
 * them), and the poll-interval check (500 records × 0.7 s = 350 s against the
 * 5-minute default; 300 records → 210 s).
 */
import type { RebalanceSim } from "../../schema";

const spec: RebalanceSim = {
  id: "message-queues-and-async/new-rebalance",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "rebalance",
  title: "What does one departure cost?",
  source: { kind: "new", heading: "Rebalance protocols, storms and mitigation", placement: "end-of-section" },
  partitions: 48,
  members: 6,
  protocols: [
    { id: "eager", label: "Eager", caption: "An eager rebalance temporarily revokes all 48 partitions: members revoke everything, rejoin, and receive a new assignment." },
    {
      id: "cooperative",
      label: "Cooperative",
      caption: "CooperativeStickyAssignor keeps assignments where possible and revokes only partitions that need to move. The client group still coordinates and can need more than one round.",
    },
    {
      id: "kip848",
      label: "KIP-848",
      caption: "The broker coordinates assignment incrementally, without the classic group-wide synchronization barrier. It reached general availability in Kafka 4.0.",
    },
    {
      id: "static-return",
      label: "Static, back in time",
      caption: "group.instance.id gives a member a stable identity. A brief restart can recover the same assignment without a full rebalance if it returns in time.",
    },
    {
      id: "static-dead",
      label: "Static, never back",
      caption: "If a static member dies, its partitions can remain idle until the session expires. Balance restart tolerance against failover time.",
    },
  ],
  poll: { records0: 500, ms0: 700, limitS: 300, maxRecords: 1000 },
  captions: {
    over: "Heartbeats show the client can still talk to Kafka, not that the application is making progress. The poll-interval guard detects a handler that never gets back to the poll loop.",
    fits: "Reducing the batch to 300 records brings the same serial work to 210 seconds before overhead. Raising the poll limit can also help long work finish, but delays replacing a stuck member.",
  },
  note: "Six members, 48 partitions and one departure, and 500 records at 0.7 s against the 5-minute max.poll.interval.ms, are the section's examples. Which survivor takes each moved partition is illustrative.",
};

export default spec;
