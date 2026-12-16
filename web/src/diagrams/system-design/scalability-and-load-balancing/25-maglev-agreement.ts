/**
 * Replaces the Maglev agreement sequence (concepts.md "Maglev: make
 * independent L4 balancers agree"). Narration comes from that section; the
 * table participant's Mermaid label "Identical lookup table" is split into a
 * label and a detail line so it fits its header.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/25-maglev-agreement",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "Independent balancers agree on the same backend",
  source: { kind: "mermaid", hash: "08732576af7af8e5", heading: "Maglev: make independent L4 balancers agree" },
  participants: [
    { id: "c", label: "Client flow X" },
    { id: "a", label: "Balancer A" },
    { id: "b", label: "Balancer B" },
    { id: "t", label: "Lookup table", detail: "identical on A and B" },
  ],
  intro:
    "Packet 1 of TCP flow X reaches balancer A, which chooses backend C. Packet 2 reaches balancer B, which must also choose C even though the two balancers do not synchronously share every connection record.",
  steps: [
    { from: "c", to: "a", label: "First packet", caption: "Packet 1 of flow X reaches balancer A." },
    {
      from: "a",
      to: "t",
      label: "Hash flow X",
      caption: "A has no local connection record for this flow yet, so it hashes the flow into its lookup table.",
    },
    {
      from: "t",
      to: "a",
      label: "Backend C",
      reply: true,
      caption: "The table answers backend C. Every balancer builds this deterministic table from the same backend set.",
    },
    {
      kind: "note",
      over: ["a"],
      text: "Store local flow record",
      caption: "A stores a local flow record. A balancer first uses its local connection record when one exists.",
    },
    { from: "c", to: "b", label: "Later packet", caption: "A later packet of the same flow reaches balancer B instead." },
    {
      from: "b",
      to: "t",
      label: "No local record, hash flow X",
      caption: "B has no local record, so it falls back to hashing flow X into its own copy of the table.",
    },
    {
      from: "t",
      to: "b",
      label: "Backend C",
      reply: true,
      caption:
        "Equal tables produce the same fallback answer: backend C. When membership changes, each balancer rebuilds the table, and some flows can move.",
    },
  ],
};

export default spec;
