/**
 * Replaces the in-flight write sequence (concepts.md "Where it breaks: a write
 * that is still in flight"). Six participants, as in the source; headers stay
 * short so six columns fit. Captions use the two paragraphs before the figure;
 * the new-old inversion paragraph right after it is left to the page (the
 * controller's `inversion` sim steps through the same case).
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "cap-theorem-and-consistency/08-inflight-write",
  topic: "cap-theorem-and-consistency",
  family: "sequence",
  title: "A write still in flight: X returns v1, then Y returns v0",
  source: { kind: "mermaid", hash: "d38b6ca286a76102", heading: "Where it breaks: a write that is still in flight" },
  participants: [
    { id: "w", label: "Writer" },
    { id: "r1", label: "R1" },
    { id: "r2", label: "R2" },
    { id: "r3", label: "R3" },
    { id: "x", label: "Reader X" },
    { id: "y", label: "Reader Y" },
  ],
  intro:
    "Start with v0 on all three replicas; a write of v1 reaches R1 first and has yet to receive a second acknowledgment. Reader X finishes before reader Y starts.",
  steps: [
    {
      from: "w",
      to: "r1",
      label: "Apply v1",
      caption: "Start with v0 on all three replicas. A write of v1 reaches R1 first.",
    },
    {
      kind: "note",
      over: ["w", "r3"],
      text: "R2 and R3 still hold v0, so the write is pending",
      tone: "warn",
      caption:
        "The write has yet to receive a second acknowledgment. The quorum intersection argument applies to a completed write's actual acknowledgment set, and at this point that set has only one member.",
    },
    {
      from: "x",
      to: "r1",
      label: "Read",
      caption: "Now put an earlier read before the stale one: reader X reads R1 while the write is still in flight.",
    },
    { from: "r1", to: "x", label: "v1", reply: true, caption: "Reader X gets v1 from R1." },
    { from: "x", to: "r2", label: "Read", caption: "X also reads R2." },
    { from: "r2", to: "x", label: "v0", reply: true, caption: "R2 still holds v0, so X gets v0 from R2." },
    {
      kind: "note",
      over: ["x"],
      text: "X returns v1",
      caption: "X picks the newer version and returns v1 without repairing it to a quorum.",
    },
    {
      from: "y",
      to: "r2",
      label: "Read after X completes",
      caption: "After X finishes, reader Y starts and reaches R2 and R3.",
    },
    { from: "r2", to: "y", label: "v0", reply: true, caption: "R2 still returns v0, because X did not write v1 back." },
    { from: "y", to: "r3", label: "Read", caption: "Y's second reply comes from R3." },
    { from: "r3", to: "y", label: "v0", reply: true, caption: "R3 also still holds v0." },
    {
      kind: "note",
      over: ["y"],
      text: "Y returns v0",
      tone: "bad",
      caption: "Both of Y's replies say v0, so Y returns v0, although X finished before Y started and returned v1.",
    },
  ],
};

export default spec;
