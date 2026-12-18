/**
 * New figure for "Ordering and partitioning": the section's illustrative hash
 * of 42 (42 % 8 = 2, 42 % 16 = 10), so an older edit can wait in partition 2
 * while the deletion is read from 10; and its hot key, 8,000 events/s split by
 * 8 suffixes into about 1,000/s each.
 */
import type { RemapSim } from "../../schema";

const spec: RemapSim = {
  id: "message-queues-and-async/new-remap",
  topic: "message-queues-and-async",
  family: "sim",
  sim: "remap",
  title: "Where does the key go?",
  source: { kind: "new", heading: "Ordering and partitioning", placement: "end-of-section" },
  key0: 42,
  counts: [8, 12, 16],
  from0: 8,
  to0: 16,
  hotRate: 8000,
  salts0: 8,
  maxSalts: 16,
  captions: {
    remap: "Changing the partition count can remap a key. If order matters during a repartition, drain or fence the old route before switching, or use versions and an explicit migration rule.",
    hot: "One celebrity key can overload its partition. A salt splits its work into several streams; a dedicated stream instead gives a heavy key isolated capacity and preserves its order.",
  },
  note: "hash(key) = key is the section's illustrative hash. The 8,000 events/s and 8 suffixes are its hot-key example, with an even split assumed; other values are illustrative.",
};

export default spec;
