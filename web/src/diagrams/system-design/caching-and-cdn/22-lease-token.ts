/**
 * Replaces the lease sequence (concepts.md "CAS protects an existing version;
 * a lease protects the right to fill"). Narration comes from that subsection:
 * no CAS token after a miss, the refill token issued on the miss, its
 * revocation by the writer's invalidation, and the rejected fill.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "caching-and-cdn/22-lease-token",
  topic: "caching-and-cdn",
  family: "sequence",
  title: "A revoked refill token blocks the stale fill",
  source: {
    kind: "mermaid",
    hash: "8352b4ee28f97c4e",
    heading: "CAS protects an existing version; a lease protects the right to fill",
  },
  participants: [
    { id: "r", label: "Reader" },
    { id: "c", label: "Lease-aware cache" },
    { id: "w", label: "Writer" },
  ],
  intro:
    "A lease covers the gap CAS leaves after a miss. The cache issues a refill token on the miss, and the writer's invalidation revokes it.",
  steps: [
    {
      from: "c",
      to: "r",
      label: "Miss with refill token T1",
      reply: true,
      caption:
        "The initial lookup misses, so there is no existing entry and no CAS token. The lease-aware cache issues refill token T1 with the miss.",
    },
    {
      kind: "note",
      over: ["r"],
      text: "Load V1, then pause",
      tone: "warn",
      caption: "The reader loads V1, then pauses before filling the cache.",
    },
    {
      from: "w",
      to: "c",
      label: "Invalidate key and revoke T1 after committing V2",
      caption: "After committing V2, the writer invalidates the key, and that invalidation revokes T1.",
    },
    {
      from: "r",
      to: "c",
      label: "Fill V1 using T1",
      caption:
        "The delayed reader submits V1 with the old token. Without a lease, a plain SET would have nothing to compare, and add could still insert old V1 into the empty slot.",
    },
    {
      from: "c",
      to: "r",
      label: "Reject revoked token",
      reply: true,
      caption:
        "The cache rejects the fill because T1 was revoked. The important question is what state survives invalidation to distinguish an authorized fresh fill from an obsolete one.",
    },
  ],
};

export default spec;
