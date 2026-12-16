/**
 * Replaces the 2PC sequence (concepts.md "Two-phase commit: prepare, then
 * decide"). The two frames name the protocol's phases from the heading; they
 * are not alternatives. Captions use the section's prepare / record / distribute
 * paragraphs, Ana's ₹30 debit and last-mug reservation, and the crash example
 * from "Why a prepared participant can block". The lost-commit paragraph under
 * the figure is not repeated.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "databases-sql-nosql-sharding-replication/20-two-phase-commit",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sequence",
  title: "2PC: both shards prepare, then the coordinator decides",
  source: { kind: "mermaid", hash: "bd99dff3bc0c1989", heading: "Two-phase commit: prepare, then decide" },
  participants: [
    { id: "c", label: "Coordinator" },
    { id: "a", label: "Shard A", detail: "wallet" },
    { id: "b", label: "Shard B", detail: "stock" },
  ],
  intro:
    "A checkout debits a wallet on shard A and reserves stock on shard B; if only the debit commits, the customer has paid without obtaining stock. Two-phase commit separates readiness from the final decision.",
  frames: [
    { label: "Phase 1: prepare", from: 0, to: 3 },
    { label: "Phase 2: decide", from: 4, to: 8 },
  ],
  steps: [
    {
      from: "c",
      to: "a",
      label: "Prepare transaction",
      caption: "The coordinator asks every participant to prepare. Wallet shard A prepares the ₹30 debit.",
    },
    {
      from: "c",
      to: "b",
      label: "Prepare transaction",
      caption: "Stock shard B prepares the last-mug reservation. Neither preparation is the final checkout success.",
    },
    {
      from: "a",
      to: "c",
      label: "Yes, prepared state is durable",
      reply: true,
      caption:
        "A participant voting yes durably records enough state to honor a later commit, and retains the required resources or locks.",
    },
    {
      from: "b",
      to: "c",
      label: "Yes, prepared state is durable",
      reply: true,
      caption: "B votes yes too, so all required votes are yes. Had any vote been no, the coordinator would record abort.",
    },
    {
      kind: "note",
      over: ["c"],
      text: "Durably record the commit decision",
      caption: "The coordinator durably records commit before it tells anyone.",
    },
    { from: "c", to: "a", label: "Commit", caption: "It then distributes the decision, starting with A." },
    {
      from: "c",
      to: "b",
      label: "Commit",
      caption:
        'Both participants must complete that same decision. Had the coordinator crashed after telling A, B would have heard only "prepared" and would need the durable decision.',
    },
    { from: "a", to: "c", label: "Completed", reply: true, caption: "Shard A completes the commit." },
    {
      from: "b",
      to: "c",
      label: "Completed",
      reply: true,
      caption:
        "Shard B completes too. Even without failure, participants retain resources while the prepare and decision messages travel.",
    },
  ],
};

export default spec;
