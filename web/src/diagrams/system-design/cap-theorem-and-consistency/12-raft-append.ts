/**
 * Replaces the Raft write sequence (concepts.md "Raft: the same agreement,
 * designed to be understood"). Captions use the paragraph before the figure,
 * the replicated-state-machine and majority lines of the "Consensus" section,
 * and the normal-write-path cost from "What it costs: one leader and odd
 * cluster sizes". The paragraph right after the figure (omitted followers,
 * committing by counting a majority) is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "cap-theorem-and-consistency/12-raft-append",
  topic: "cap-theorem-and-consistency",
  family: "sequence",
  title: "Raft: a write commits once a majority of five has stored it",
  source: { kind: "mermaid", hash: "43309e0f4a1f58af", heading: "Raft: the same agreement, designed to be understood" },
  participants: [
    { id: "c", label: "Client" },
    { id: "l", label: "Leader" },
    { id: "a", label: "Follower A" },
    { id: "b", label: "Follower B" },
  ],
  intro:
    "Five replicas run Raft, and a candidate needs three votes to become leader for a term. Here the elected leader replicates one client write.",
  steps: [
    {
      from: "c",
      to: "l",
      label: "Write X",
      caption: "The client sends write X to the leader. One leader handles writes for its group.",
    },
    {
      kind: "self",
      at: "l",
      label: "Append X in current term",
      caption: "The leader appends X to its log in the current term, Raft's numbered period of leadership.",
    },
    {
      from: "l",
      to: "a",
      label: "AppendEntries with X",
      caption: "Raft separates election from log replication. The leader replicates X to Follower A with AppendEntries.",
    },
    { from: "l", to: "b", label: "AppendEntries with X", caption: "It sends the same entry to Follower B." },
    { from: "a", to: "l", label: "Stored", reply: true, caption: "Follower A stores X and replies." },
    { from: "b", to: "l", label: "Stored", reply: true, caption: "Follower B stores X and replies." },
    {
      kind: "note",
      over: ["l", "b"],
      text: "Leader plus two followers is a majority of five",
      tone: "ok",
      caption:
        "The leader's own copy and two stored replies make three of five, the same majority a candidate needs to win an election. Any two majorities intersect.",
    },
    {
      kind: "self",
      at: "l",
      label: "Commit and apply X",
      caption:
        "The leader commits X and applies it. A replicated state machine applies the same committed log, in order, to the same starting state.",
    },
    {
      from: "l",
      to: "c",
      label: "Acknowledge write",
      reply: true,
      caption:
        "Then the leader acknowledges the write. The normal write path needs at least one network round trip to enough replicas, plus the work to persist and apply the entry.",
    },
  ],
};

export default spec;
