/**
 * New figure for "What it costs: every query is a correctness choice": pick a
 * write level and a read level and see whether every acknowledged write set
 * must meet every read set. The default is the section's example: three
 * replicas in us-east and three in eu-west, LOCAL_QUORUM write in us-east and
 * LOCAL_QUORUM read in eu-west, which can be completely disjoint.
 */
import type { ClSim } from "../../schema";

const spec: ClSim = {
  id: "cap-theorem-and-consistency/new-cl",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "cl",
  title: "Must this read meet this write?",
  source: { kind: "new", heading: "What it costs: every query is a correctness choice", placement: "end-of-section" },
  topologies: [
    {
      id: "one-dc",
      label: "3 replicas, one data center",
      replicas: [
        { id: "R1", dc: "dc1" },
        { id: "R2", dc: "dc1" },
        { id: "R3", dc: "dc1" },
      ],
      writeDc: "dc1",
      readDcs: ["dc1"],
      caption: "One data center (illustrative)",
    },
    {
      id: "two-dc",
      label: "3 in us-east + 3 in eu-west",
      replicas: [
        { id: "US1", dc: "us-east" },
        { id: "US2", dc: "us-east" },
        { id: "US3", dc: "us-east" },
        { id: "EU1", dc: "eu-west" },
        { id: "EU2", dc: "eu-west" },
        { id: "EU3", dc: "eu-west" },
      ],
      writeDc: "us-east",
      readDcs: ["us-east", "eu-west"],
      caption: "Writes coordinated in us-east",
    },
  ],
  writeLevels: ["ONE", "LOCAL_ONE", "LOCAL_QUORUM", "QUORUM", "EACH_QUORUM", "ALL"],
  readLevels: ["ONE", "LOCAL_ONE", "LOCAL_QUORUM", "QUORUM", "ALL"],
  write0: "LOCAL_QUORUM",
  read0: "LOCAL_QUORUM",
  topology0: "two-dc",
  captions: {
    overlap: "Quorum overlap protects reads after an acknowledged write. The overlap math alone leaves the in-flight races open.",
    miss: "These two levels can count completely different replicas. If replication is still in flight, the read can show the old value.",
  },
  note: "Each highlighted set is the smallest the level accepts; when every pair overlaps, the figure shows the pair with the least overlap. Only home replicas count, as for Cassandra's quorum levels. EACH_QUORUM is offered for writes only. The one-data-center topology is illustrative.",
};

export default spec;
