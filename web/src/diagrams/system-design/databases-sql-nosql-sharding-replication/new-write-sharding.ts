/**
 * New figure for "Spreading the writes of one row": 24,000 increments per
 * second on one logical counter, split over N physical keys against the
 * section's assumed 1,000-unit per-partition write limit. 32 keys give 750
 * each (the section's example); 24 is the no-headroom lower bound.
 */
import type { WriteShardSim } from "../../schema";

const spec: WriteShardSim = {
  id: "databases-sql-nosql-sharding-replication/new-write-sharding",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "writeshard",
  title: "Split one hot counter across keys",
  source: { kind: "new", heading: "Spreading the writes of one row", placement: "end-of-section" },
  rate: 24000,
  limit: 1000,
  key: "sale",
  keys0: 32,
  maxKeys: 64,
  captions: {
    ok: "Write sharding creates several physical counters for one logical total. The price is read fan-out: reading the entire logical set still needs all relevant buckets.",
    edge: "At 24,000 increments per second, you need at least 24 partitions' worth of that maximum write capacity. This lower bound provides no headroom.",
    over: "One item does not become independently writable just because the table has more partitions: each counter key here still exceeds the single-partition write ceiling.",
  },
  note: "Assumes each increment is a nontransactional update consuming one write unit, against DynamoDB's documented 1,000 write units per second per partition. Different suffix names can initially share a physical partition, and random assignment has variance: monitor real placement and throttling.",
};

export default spec;
