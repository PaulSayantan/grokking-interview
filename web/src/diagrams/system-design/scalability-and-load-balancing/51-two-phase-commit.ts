/**
 * Replaces the two-phase commit timeline (concepts.md "Coordinating writes
 * across shards"). Frames mark the prepare and commit phases; captions come
 * from that section's 2PC paragraph.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/51-two-phase-commit",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "Two-phase commit across the inventory and order shards",
  source: { kind: "mermaid", hash: "a5f6f8f91fd8ba11", heading: "Coordinating writes across shards" },
  participants: [
    { id: "c", label: "Coordinator" },
    { id: "a", label: "Inventory shard" },
    { id: "b", label: "Order shard" },
  ],
  intro:
    "Placing an order updates inventory on one shard and creates the order on another. With two-phase commit (2PC), both writes follow one shared commit decision.",
  frames: [
    { label: "Prepare", from: 0, to: 3 },
    { label: "Commit", from: 4, to: 6 },
  ],
  steps: [
    {
      from: "c",
      to: "a",
      label: "Prepare inventory update",
      caption: "The coordinator first asks each participant to prepare, starting with the inventory update.",
    },
    {
      from: "a",
      to: "c",
      label: "Prepared",
      reply: true,
      caption: "A prepared participant reserves resources and promises it can commit.",
    },
    {
      from: "c",
      to: "b",
      label: "Prepare order write",
      caption: "Next the coordinator asks the order shard to prepare the write that creates the order.",
    },
    {
      from: "b",
      to: "c",
      label: "Prepared",
      reply: true,
      caption:
        "Both participants are prepared. If the network or coordinator fails after prepare, a participant may hold locks until it learns the outcome.",
    },
    {
      kind: "self",
      at: "c",
      label: "Record commit decision",
      caption: "All participants agreed, so the coordinator records a commit. If they could not all prepare, it would record an abort.",
    },
    {
      from: "c",
      to: "a",
      label: "Commit",
      caption: "Participants act on that shared decision. The inventory shard commits.",
    },
    {
      from: "c",
      to: "b",
      label: "Commit",
      caption:
        "The order shard commits the same decision. Use 2PC when an operation needs a shared commit decision and the database supports its coordination cost.",
    },
  ],
};

export default spec;
