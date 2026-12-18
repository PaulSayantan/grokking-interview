/**
 * New figure for "Capacity estimation and back-of-envelope", placed after the
 * opening paragraph: the section's clickstream (100 million users × 50 events
 * × 500 bytes, peak × 3) as a calculator. Defaults reproduce the table: 5
 * billion/day, 57,870/s, about 174,000/s at peak, 87 MB/s, 9 partitions at
 * 10 MB/s, 2.5 TB/day, 52.5 TB for 7 days × 3 copies, 174 MB/s to two
 * followers, and 22 consumers at 8,000/s.
 */
import type { MqCapSim } from "../../schema";

const spec: MqCapSim = {
  id: "message-queues-and-async/new-mqcap",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "mqcap",
  title: "Size the stream",
  source: { kind: "new", heading: "Capacity estimation and back-of-envelope", placement: "after-heading" },
  users: [10e6, 50e6, 100e6, 200e6, 500e6, 1e9],
  eventsPerUser: [10, 20, 50, 100, 200],
  bytes: [200, 500, 1000, 2000],
  peak: [2, 3, 5],
  i0: { users: 2, eventsPerUser: 2, bytes: 1, peak: 1 },
  partitionMBs: 10,
  days: 7,
  copies: 3,
  perConsumer: 8000,
  caption: "Estimate rate first, then bandwidth, then partitions and storage. The 10 MB/s per partition is an illustrative planning rate; benchmark your own settings and hardware.",
  note: "Defaults are the section's clickstream in decimal MB and TB. Other input values are illustrative, and a peak of × 5 stands in for a spiky launch; reads, compression and overhead are not modeled.",
};

export default spec;
