/**
 * New figure for "Fix application query shape too": the N+1 query problem
 * as round-trip time. The default is the section's example: 100 orders,
 * 2 ms per sequential round trip, 101 queries ≈ 202 ms against about 4 ms
 * for one orders query plus one batched items query.
 */
import type { NPlusOneSim } from "../../schema";

const spec: NPlusOneSim = {
  id: "databases-sql-nosql-sharding-replication/new-n-plus-one",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "nplusone",
  title: "Round trips: one call per order or one batch",
  source: { kind: "new", heading: "Fix application query shape too", placement: "end-of-section" },
  orders0: 100,
  maxOrders: 200,
  rttMs0: 2,
  caption:
    "Loading 100 orders with one query, then querying items once for each order, is 101 queries: the N+1 query problem. Batching related lookups or using an appropriate join can reduce round trips dramatically.",
  note: "Counts only sequential round trips before useful query work; the section's example uses 2 ms per round trip. Returned rows, transfer size, and execution time still matter.",
};

export default spec;
