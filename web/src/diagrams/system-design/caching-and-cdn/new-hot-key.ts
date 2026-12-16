/**
 * New figure for "L1 caching: absorb reads inside each application": the
 * hot-key numbers from "Hot keys and sharding" (24,000 reads/s on one key,
 * a 20,000/s node), key splitting (about 6,000/s per copy at four copies),
 * and L1 on 63 servers with a 1 s TTL (about 63 reads/s reach the shared cache).
 */
import type { HotKeySim } from "../../schema";

const spec: HotKeySim = {
  id: "caching-and-cdn/new-hot-key",
  topic: "caching-and-cdn",
  family: "sim",
  sim: "hotkey",
  title: "One hot key against one owner's capacity",
  source: { kind: "new", heading: "L1 caching: absorb reads inside each application", placement: "end-of-section" },
  keyRate: 24000,
  nodeCapacity: 20000,
  copies0: 4,
  maxCopies: 8,
  servers: 63,
  l1TtlS: 1,
  modes: [
    {
      id: "owner",
      label: "One owner",
      caption:
        "One popular key receives 24,000 reads per second, but its cache node has a measured capacity of 20,000. Sharding does not divide one key's requests, so the owner is 4,000 reads per second short.",
    },
    {
      id: "split",
      label: "Key splitting",
      caption:
        "Store the same value under several physical keys, such as hotkey:0..N-1, and let readers choose a copy at random. With four well-distributed copies, the 24,000 reads become roughly 6,000 per second per copy.",
    },
    {
      id: "l1",
      label: "L1 caching",
      caption:
        "Each of 63 application servers keeps the key for 1 s and coalesces its own misses, so the shared cache receives roughly one fetch per server per second: about 63 rather than 24,000.",
    },
  ],
  note: "Key splitting assumes the copies land on different nodes (check actual placement; hash tags can force them into one slot), and every write must update or invalidate every copy. L1 trades coherence for load: every process has its own potentially old copy.",
};

export default spec;
