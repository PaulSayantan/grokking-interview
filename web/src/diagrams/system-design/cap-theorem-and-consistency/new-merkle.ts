/**
 * New figure for "Merkle-tree repair: comparing whole replicas cheaply":
 * compare two replicas' hash trees from the root, descending only where hashes
 * differ. With one differing leaf of 8 the descent compares 7 hashes; with
 * every leaf differing it compares all 15.
 */
import type { MerkleSim } from "../../schema";

const spec: MerkleSim = {
  id: "cap-theorem-and-consistency/new-merkle",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "merkle",
  title: "Which ranges must the replicas exchange?",
  source: { kind: "new", heading: "Merkle-tree repair: comparing whole replicas cheaply", placement: "end-of-section" },
  leaves: 8,
  diff0: [5],
  captions: {
    same: "Matching hashes let the replicas skip the matching data, assuming the range boundaries match and ignoring hash collisions.",
    diff: "With one differing leaf in a balanced binary tree of N leaves, the descent takes O(log N) hash comparisons. Widespread differences can require looking at O(N) nodes.",
  },
  note: "Two replicas of the section's 100 GB range, split into 8 key ranges (illustrative). The 4-digit hashes are illustrative digests. Select a range to make replica B differ there.",
};

export default spec;
