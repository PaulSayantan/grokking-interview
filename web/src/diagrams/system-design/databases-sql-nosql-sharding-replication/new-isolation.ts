/**
 * New figure for "The anomaly ladder: what each level prevents": the section's
 * level-by-anomaly table (cells quoted) with each anomaly's concrete shop
 * sequence from the mapping table. Pick a level to see which anomalies it
 * still allows; pick an anomaly to read its sequence and the exact cell.
 */
import type { IsolationSim } from "../../schema";

const spec: IsolationSim = {
  id: "databases-sql-nosql-sharding-replication/new-isolation",
  topic: "databases-sql-nosql-sharding-replication",
  family: "sim",
  sim: "isolation",
  title: "What each isolation level prevents",
  source: { kind: "new", heading: "The anomaly ladder: what each level prevents", placement: "end-of-section" },
  anomalies: [
    {
      id: "dirty",
      label: "Dirty read",
      definition: "sees an uncommitted change that might later roll back.",
      steps: ["T1 temporarily writes balance ₹70.", "T2 reads it.", "T1 rolls back to ₹100.", "T2 observed a value that never committed."],
    },
    {
      id: "nonrepeat",
      label: "Non-repeatable read",
      definition: "sees the same row change between reads.",
      steps: ["A report reads ₹100.", "Checkout commits ₹70.", "The report's next statement reads ₹70."],
    },
    {
      id: "phantom",
      label: "Phantom",
      definition: "appears when repeating a predicate query returns a changed matching set.",
      steps: ["A report counts five paid orders.", "Another transaction adds a matching paid order.", "The repeated query counts six."],
    },
    {
      id: "lost",
      label: "Lost update",
      definition: "occurs when a read-modify-write sequence overwrites another change.",
      steps: ["Two refund transactions read ₹100.", "They calculate ₹110 and ₹120.", "Blindly storing both leaves ₹120 rather than ₹130."],
    },
    {
      id: "skew",
      label: "Write skew",
      definition: "occurs when transactions update different rows but jointly violate a rule over the rows they read.",
      steps: ["Two approvers each see the other online.", "Each turns itself offline.", "A rule requiring one available approver is broken."],
    },
  ],
  levels: [
    {
      id: "ru",
      label: "Read Uncommitted",
      caption:
        "Read Uncommitted, where truly implemented, allows every anomaly in the table. PostgreSQL treats Read Uncommitted as Read Committed, so names alone do not determine behavior.",
      cells: ["Allowed", "Allowed", "Allowed", "Possible", "Possible"],
      verdicts: ["allowed", "allowed", "allowed", "allowed", "allowed"],
    },
    {
      id: "rc",
      label: "Read Committed",
      caption:
        "An ACID database can run at Read Committed, and that level permits some concurrency anomalies. Read Committed often uses a new snapshot per statement.",
      cells: ["Prevented", "Allowed", "Allowed", "Possible with unsafe read-modify-write", "Possible"],
      verdicts: ["prevented", "allowed", "allowed", "allowed", "allowed"],
    },
    {
      id: "rr",
      label: "Repeatable Read (SQL)",
      caption:
        "SQL Repeatable Read in general prevents dirty and non-repeatable reads. The standard permits phantoms, and lost updates and write skew depend on the engine and operation.",
      cells: ["Prevented", "Prevented", "Engine-dependent; the standard permits phantoms", "Engine/operation-dependent", "May remain"],
      verdicts: ["prevented", "prevented", "depends", "depends", "depends"],
    },
    {
      id: "si",
      label: "Snapshot isolation",
      caption:
        "Snapshot isolation, including PostgreSQL Repeatable Read, keeps a transaction-level snapshot. Its same-row conflict rule, first-committer-wins, does not catch two transactions updating different rows.",
      cells: [
        "Prevented",
        "Prevented",
        "Prevented within the transaction's snapshot",
        "Conflicting updates to the same row are rejected under the engine's snapshot-conflict rules",
        "Possible",
      ],
      verdicts: ["prevented", "prevented", "prevented", "prevented", "allowed"],
    },
    {
      id: "ser",
      label: "Serializable",
      caption: "Committed transactions are equivalent to some serial order. Transactions may wait or abort and require retry.",
      cells: ["Prevented", "Prevented", "Prevented as a serialization anomaly", "Prevented for correctly scoped transactions", "Prevented"],
      verdicts: ["prevented", "prevented", "prevented", "prevented", "prevented"],
    },
  ],
  initialLevel: "rc",
  initialAnomaly: "lost",
  note: "Each sequence is a separate scenario; its result depends on isolation and the exact statements used. Atomic SQL updates and explicit locks can also protect specific operations at weaker levels: an atomic balance = balance + amount is different from storing a value calculated from an earlier read.",
};

export default spec;
