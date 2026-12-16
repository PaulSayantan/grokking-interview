/**
 * New figure for "Semi-sync and consensus are related choices, not
 * synonyms": the section's order 9001 table (leader A, followers B and C)
 * as lanes showing which copies hold the write's log position (P17) when
 * checkout is acknowledged, then what a read from C or a leader failure
 * 50 ms later (the section's opening question) can show.
 */
import type { ReplagSim } from "../../schema";

const spec: ReplagSim = {
  id: "databases-sql-nosql-sharding-replication/new-replication-ack",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "replag",
  title: "What did the acknowledgement wait for?",
  source: { kind: "new", heading: "Semi-sync and consensus are related choices, not synonyms", placement: "end-of-section" },
  replicas: ["A", "B", "C"],
  position: "P17",
  prior: "P16",
  seenNew: "paid",
  seenOld: "created",
  readFrom: "C",
  failMs: 50,
  caption:
    "A database says a payment was recorded, then fails 50 ms later. What a replacement leader or a replica can truthfully show depends on what the original acknowledgement waited for.",
  policies: [
    {
      id: "async",
      label: "Async",
      waits: "A's local commit policy. B and C may still be behind.",
      has: ["A"],
      read: "C may still be behind, so Ana's read can show created although checkout said paid. A position-aware router waits, chooses a replica at P17 or later, or reads the primary.",
      fail: "If failover chooses a replica missing recent commits, the acknowledged payment may be absent from the surviving service.",
    },
    {
      id: "one",
      label: "One sync copy",
      waits: "A plus B's configured acknowledgement condition. C may lag.",
      has: ["A", "B"],
      read: "C may lag, so a read from C can still show created. B satisfied the configured condition before success.",
      fail: "Waiting for durable storage on B can protect against losing A, if recovery promotes a replica that actually contains the acknowledged write.",
    },
    {
      id: "all",
      label: "All copies",
      waits: "A, B, and C satisfy the configured conditions. Slow C delays success.",
      has: ["A", "B", "C"],
      read: "C satisfied the configured condition before success. Receipt, durable storage and application are separate milestones, so whether C's read shows paid depends on which one was required.",
      fail: "Every copy satisfied the configured condition before success. Losing all required copies is outside that guarantee.",
    },
    {
      id: "majority",
      label: "Majority consensus",
      waits: "The protocol establishes the required majority-backed log state. It also governs leadership and recovery.",
      has: ["A", "B"],
      read: "Here the majority is A and B, so C can lag and a read from C can still show created.",
      fail: "The protocol governs leadership and recovery, so a replacement leader comes from the majority-backed log state that holds the acknowledged write.",
    },
  ],
  initialPolicy: "async",
  note: "Order 9001 on leader A with followers B and C, as in the section's table. Which follower forms the majority, and when each copy applies P17, are illustrative. Some configurations fall back to async behavior when the required replica is unavailable.",
};

export default spec;
