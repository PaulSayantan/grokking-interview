/**
 * New figure for "Consumer groups, offsets, backpressure and consumer lag":
 * the section's 12-partition topic, 6,000 events/s arriving and 1,200/s per
 * member. Presets: four members (lag +1,200/s), a fifth joining (3/3/2/2/2),
 * six members clearing a 72,000 backlog in about a minute, and 16 members
 * (4 idle). The optional 3D view draws each partition's lag over recent seconds.
 */
import type { GroupSim } from "../../schema";

const spec: GroupSim = {
  id: "message-queues-and-async/new-group",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "group",
  title: "Does the group keep up?",
  source: { kind: "new", heading: "Consumer groups, offsets, backpressure and consumer lag", placement: "end-of-section" },
  partitions: 12,
  arrival: 6000,
  perMember: 1200,
  maxMembers: 16,
  seconds: 120,
  t0: 30,
  presets: [
    {
      id: "four",
      label: "4 members",
      members: 4,
      backlog: 0,
      caption: "Four members of one group can each own three partitions. If 6,000 events per second arrive and four consumers finish 1,200 each, lag grows by about 1,200 events per second.",
    },
    {
      id: "five",
      label: "A 5th joins",
      members: 5,
      backlog: 0,
      caption: "When a fifth member joins, a balanced assignment could give two members three partitions and three members two. Redistributing partitions is a rebalance.",
    },
    {
      id: "six",
      label: "6 members, 72,000 queued",
      members: 6,
      backlog: 72000,
      caption: "Six consumers at the same rate would finish 7,200 per second and clear 72,000 queued events in a minute, assuming the work is balanced and the database can sustain the new rate.",
    },
    {
      id: "sixteen",
      label: "16 members",
      members: 16,
      backlog: 0,
      caption: "Classic groups assign a partition to one member at a time, so more than 12 members for this topic would leave members idle.",
    },
  ],
  view3d: { family: "lag" },
  note: "12 partitions, 6,000 events/s, 1,200/s per member and the 72,000 backlog are the section's example. Arrivals split evenly across partitions and each member spreads its capacity over the partitions it owns (illustrative); database limits and rebalance pauses are not modeled.",
};

export default spec;
