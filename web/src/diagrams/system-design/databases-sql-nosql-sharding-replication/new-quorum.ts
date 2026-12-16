/**
 * New figure for "Leaderless: contact a set of replicas": the section's
 * N = 3, W = 2, R = 2 example on order 9001 (V1 created, V2 paid). The write
 * lands on the first W replicas and the read consults the last R, so the
 * default reads B and C after A and B acknowledged V2. The sloppy option
 * stores one acknowledgement on substitute D, which a read of B and C misses.
 */
import type { QuorumSim } from "../../schema";

const spec: QuorumSim = {
  id: "databases-sql-nosql-sharding-replication/new-quorum",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "quorum",
  title: "Do the read and write sets overlap?",
  source: { kind: "new", heading: "Leaderless: contact a set of replicas", placement: "end-of-section" },
  replicas: ["A", "B", "C"],
  substitute: "D",
  w0: 2,
  r0: 2,
  before: "V1 created",
  after: "V2 paid",
  record: "9001",
  captions: {
    overlap:
      "With W + R > N, any read set overlaps any acknowledged write set within the same fixed replica group. Overlap is useful, but the read must still select the appropriate version.",
    miss: "With W + R not greater than N, a read set can miss every replica that acknowledged the write, just as a read of C alone can miss V2.",
    sloppy:
      "A sloppy quorum stores the write on a reachable substitute outside the normal replica set. The write on D may not intersect a read of B and C at all; hinted handoff later returns the change to its intended owners.",
  },
  note: "The write lands on the first W replicas and the read consults the last R, as in the section's order 9001 example. Overlap is not a complete proof of linearizability: concurrent writes, partial writes, membership changes and conflict rules still matter.",
};

export default spec;
