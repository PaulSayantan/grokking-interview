/**
 * New figure for "Session and client-centric consistency guarantees": route
 * the next read and see whether the session's promise holds. Read-your-writes
 * uses the section's example (name "Ana" committed at position 42, a replica
 * applied through 41, token wait or primary fallback, sticky routing).
 * Monotonic reads reuses the same positions, which is illustrative.
 */
import type { SessionSim } from "../../schema";

const spec: SessionSim = {
  id: "cap-theorem-and-consistency/new-session",
  topic: "cap-theorem-and-consistency",
  family: "sim",
  sim: "session",
  title: "Does this read keep the session's promise?",
  source: { kind: "new", heading: "Session and client-centric consistency guarantees", placement: "end-of-section" },
  replicas: [
    { id: "primary", label: "Primary", applied: 42 },
    { id: "replica", label: "Read replica", applied: 41 },
  ],
  guarantees: [
    {
      id: "ryw",
      label: "Read-your-writes",
      caption: "You change your profile name to “Ana” and reload. The write committed at position 42; the read replica has applied only through 41.",
      routes: [
        {
          id: "any",
          label: "Any replica, no token",
          target: "replica",
          returns: "old name",
          ok: false,
          text: "The write succeeded, but the read went to a replica that had yet to apply it, so the response still shows the old name.",
        },
        {
          id: "sticky",
          label: "Sticky to the replica",
          target: "replica",
          returns: "old name",
          ok: false,
          text: "Sticky routing pins the session to one replica, but the pinned replica still has to be current enough to show the write. Through 41, it is not.",
        },
        {
          id: "wait",
          label: "Token 42: wait",
          target: "replica",
          returns: "waits to apply 42, then Ana",
          ok: true,
          text: "The client carries a token for position 42, and the replica waits until it applies that position before answering. Waiting adds latency.",
        },
        {
          id: "fallback",
          label: "Token 42: fall back",
          target: "primary",
          returns: "Ana",
          ok: true,
          text: "The replica has not applied position 42, so the request falls back to the primary. Falling back consumes primary capacity.",
        },
      ],
    },
    {
      id: "mr",
      label: "Monotonic reads",
      caption: "You see a comment, then refresh again. Monotonic reads prevent a return to a version older than one the session already observed.",
      routes: [
        {
          id: "lagging",
          label: "Refresh hits the lagging replica",
          target: "replica",
          returns: "comment gone",
          ok: false,
          text: "The session already observed position 42 on the primary. A refresh served from a replica applied only through 41 goes back to an older version.",
        },
        {
          id: "token",
          label: "Minimum-version token 42",
          target: "replica",
          returns: "waits for 42, then the comment",
          ok: true,
          text: "The refresh carries a minimum-version token, so the replica answers only once it has applied position 42.",
        },
        {
          id: "same",
          label: "Stay on the same node",
          target: "primary",
          returns: "the comment again",
          ok: true,
          text: "Staying on the node the session read from works while its applied state can only advance. If it fails, the replacement may be behind.",
        },
      ],
    },
  ],
  note: "The name “Ana”, commit position 42 and a replica applied through 41 are the section's read-your-writes example. Reusing those positions for monotonic reads is illustrative.",
};

export default spec;
