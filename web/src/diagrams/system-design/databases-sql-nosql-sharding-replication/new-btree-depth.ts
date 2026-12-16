/**
 * New figure for "B+tree: keep keys in searchable order": how many levels a
 * B+tree needs for a row count at a given fan-out. The default (300 M rows at
 * 500 entries per page) lands on the section's "about 3–4 levels deep even
 * with hundreds of millions of rows". Entries per page are illustrative.
 */
import type { BtreeSim } from "../../schema";

const spec: BtreeSim = {
  id: "databases-sql-nosql-sharding-replication/new-btree-depth",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "btree",
  title: "How deep does a B+tree get?",
  source: { kind: "new", heading: "B+tree: keep keys in searchable order", placement: "end-of-section" },
  rows: [1e3, 1e4, 1e5, 1e6, 1e7, 1e8, 3e8, 1e9],
  rowsI0: 6,
  fanouts: [100, 500, 1000],
  fanout0: 500,
  caption:
    "Its search height is O(log N). High fan-out can keep an index only about 3–4 levels deep even with hundreds of millions of rows, depending on key and page sizes.",
  note: "Entries per page are illustrative; real fan-out depends on key and page sizes. The root and upper levels may already be in memory, so a tree level does not necessarily imply a physical disk read.",
};

export default spec;
