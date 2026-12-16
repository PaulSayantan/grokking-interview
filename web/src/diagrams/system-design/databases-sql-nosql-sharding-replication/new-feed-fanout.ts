/**
 * New figure for "The celebrity problem in feeds": feed writes one post
 * causes under fan-out on write (one per follower) versus storing it once for
 * read-time retrieval (hybrid fan-out's celebrity path). The default is the
 * section's 100 M followers.
 */
import type { FanoutSim } from "../../schema";

const spec: FanoutSim = {
  id: "databases-sql-nosql-sharding-replication/new-feed-fanout",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "fanout",
  title: "One post, how many feed writes?",
  source: { kind: "new", heading: "The celebrity problem in feeds", placement: "end-of-section" },
  followers: [100, 1e3, 1e4, 1e5, 1e6, 1e7, 1e8],
  followersI0: 6,
  modes: [
    {
      id: "push",
      label: "Fan-out on write",
      caption:
        "Fan-out-on-write copies a post into followers' feed entries. With 100 M followers, one celebrity post can create 100 M feed writes, even if each individual feed key is well distributed.",
    },
    {
      id: "pull",
      label: "Store once, pull at read",
      caption:
        "Hybrid fan-out stores celebrity posts separately and merges them during feed reads. The system trades some read-time assembly for a much smaller celebrity write burst.",
    },
  ],
  note: "Hybrid fan-out pushes ordinary accounts' posts into follower feeds and pulls celebrity posts at read time. The threshold between them depends on measured fan-out cost and reader behavior.",
};

export default spec;
