/**
 * Replaces the active-probe timeline (concepts.md "Active checks: send a known
 * probe"). Times, the 2-second timeout and the 3-failure threshold are the
 * section's own example values.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "scalability-and-load-balancing/26-active-probes",
  topic: "scalability-and-load-balancing",
  family: "sequence",
  title: "Three failed probes remove a backend",
  source: { kind: "mermaid", hash: "2f978a291b9e7693", heading: "Active checks: send a known probe" },
  participants: [
    { id: "lb", label: "Load balancer" },
    { id: "a", label: "Backend A" },
    { id: "b", label: "Backend B" },
  ],
  intro:
    "A fails just after a successful probe at t=0. Probes run every 10 seconds, each waits at most 2 seconds, and 3 consecutive failures remove the target.",
  steps: [
    {
      from: "lb",
      to: "a",
      label: "t=10 GET /healthz",
      caption: "The next probe starts at t=10. A synthetic request such as GET /healthz tests a target that real traffic says nothing about.",
    },
    {
      from: "a",
      to: "lb",
      label: "timeout, failure 1 of 3",
      reply: true,
      lost: true,
      caption: "No answer within the 2-second timeout counts as one failure. One failed probe does not eject A.",
    },
    { from: "lb", to: "a", label: "t=20 GET /healthz", caption: "The probe at t=20 tests A again." },
    {
      from: "a",
      to: "lb",
      label: "timeout, failure 2 of 3",
      reply: true,
      lost: true,
      caption: "Two consecutive failures: still below the unhealthy threshold of 3.",
    },
    { from: "lb", to: "a", label: "t=30 GET /healthz", caption: "The probe at t=30 is the third in a row." },
    {
      from: "a",
      to: "lb",
      label: "timeout, failure 3 of 3",
      reply: true,
      lost: true,
      caption:
        "The third failure reaches the threshold. An immediate failure puts removal near t=30; if this probe uses the full 2-second timeout, removal happens around t=32.",
    },
    {
      kind: "note",
      over: ["lb", "a"],
      text: "Remove A from the eligible pool",
      tone: "bad",
      caption:
        "Thresholds create hysteresis: more evidence than one noisy observation is needed, so a brief pause or dropped packet does not make the target flap.",
    },
    {
      from: "lb",
      to: "b",
      label: "Send new traffic to B",
      caption:
        "New traffic goes to B. Aggressive settings shorten the time users spend on a failed target but increase false ejections.",
    },
  ],
};

export default spec;
