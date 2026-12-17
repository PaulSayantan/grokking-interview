/**
 * New figure for "Where it breaks: a write that is still in flight": step
 * through the section's new-old inversion (v1 reaches R1 only; X reads R1 and
 * R2 and returns v1; Y then reads R2 and R3 and returns v0), and compare it
 * with the fix the section names: X writes the highest version back to a
 * quorum before returning.
 */
import type { InversionSim } from "../../schema";

const spec: InversionSim = {
  id: "cap-theorem-and-consistency/new-inversion",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "inversion",
  title: "Can a later read go back in time?",
  source: { kind: "new", heading: "Where it breaks: a write that is still in flight", placement: "end-of-section" },
  steps: [
    { label: "Start", plain: "Start with v0 on all three replicas.", repair: "Start with v0 on all three replicas." },
    {
      label: "Write reaches R1",
      plain: "A write of v1 reaches R1 first. It has yet to receive a second acknowledgment, so the write is still pending.",
      repair: "A write of v1 reaches R1 first. It has yet to receive a second acknowledgment, so the write is still pending.",
    },
    {
      label: "Reader X",
      plain: "Reader X gets v1 from R1 and v0 from R2. It picks the newer version and returns v1 without repairing it to a quorum.",
      repair: "Reader X finds the highest version, v1, and writes it back to a quorum, R1 and R2, before returning v1.",
    },
    {
      label: "Reader Y",
      plain: "After X finishes, reader Y reaches R2 and R3. Both still hold v0, so Y returns v0 even though X already returned v1.",
      repair: "After X finishes, reader Y reaches R2 and R3. R2 now holds v1, so Y returns v1.",
    },
  ],
  verdicts: {
    inversion: "New-old inversion: Y returns v0 after X returned v1",
    repaired: "No inversion: Y sees v1 after X returned it",
  },
  note: "Replicas R1, R2 and R3, X reading R1 and R2 and Y reading R2 and R3 follow the section's example. Writing back to R2 is one choice of quorum, since R1 already holds v1.",
};

export default spec;
