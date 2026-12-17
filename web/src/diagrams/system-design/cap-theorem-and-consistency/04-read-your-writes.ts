/**
 * Replaces the read-your-writes sequence (concepts.md "Session and
 * client-centric consistency guarantees"). The source has no alt block: the
 * replica waits for position 42, then answers. Captions use the section's
 * "Ana" opening, the read-your-writes row of its table, and the sticky-routing
 * paragraph's wait / fall back / report choices. The LSN paragraph right
 * after the figure is left to the page.
 */
import type { SequenceSpec } from "../../schema";

const spec: SequenceSpec = {
  id: "cap-theorem-and-consistency/04-read-your-writes",
  topic: "cap-theorem-and-consistency",
  family: "sequence",
  title: "The reload waits until the replica has position 42",
  source: { kind: "mermaid", hash: "c1e5fd455ddba83c", heading: "Session and client-centric consistency guarantees" },
  participants: [
    { id: "u", label: "User" },
    { id: "p", label: "Primary" },
    { id: "r", label: "Read replica" },
  ],
  intro:
    "You change your profile name to “Ana” and reload. Read-your-writes means a later read includes the effect of the user's prior write or a version that supersedes it.",
  steps: [
    {
      from: "u",
      to: "p",
      label: "Change name to Ana",
      caption: "The user changes the profile name to “Ana”, and the write goes to the primary.",
    },
    {
      from: "p",
      to: "u",
      label: "Commit at position 42",
      reply: true,
      caption: "The write succeeds. The primary has committed it at position 42 in its replication log.",
    },
    {
      from: "u",
      to: "r",
      label: "Read profile, minimum position 42",
      caption:
        "The reload goes to a read replica and carries minimum position 42, so only a replica known to have the write may answer it.",
    },
    {
      kind: "note",
      over: ["r"],
      text: "Replica has only applied through 41",
      tone: "warn",
      caption:
        "The replica has only applied through 41. Answering now would show the old name: the write succeeded, but this replica has yet to apply it.",
    },
    {
      from: "p",
      to: "r",
      label: "Apply position 42",
      reply: true,
      caption:
        "The replica applies position 42. A service that promises read-your-writes has to wait, fall back to a sufficiently current replica, or report that it cannot serve the read.",
    },
    {
      from: "r",
      to: "u",
      label: "Return current profile",
      reply: true,
      caption:
        "The replica returns the current profile, with the name Ana. A session guarantee constrains only what this client's operations observe; other clients may still see a different version.",
    },
  ],
};

export default spec;
