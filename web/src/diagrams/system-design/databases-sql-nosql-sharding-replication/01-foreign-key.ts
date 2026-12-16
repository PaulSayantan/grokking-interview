/**
 * Replaces the accounts/payments foreign-key flowchart (concepts.md "Put rules
 * close to the data"). A static figure: the source draws two separate chains,
 * the relationship and the rule, with no branch to step through. The caption
 * quotes the section's opening and its rules table (payment 5001, account 42,
 * account 999).
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/01-foreign-key",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A payment must point to a real account",
  source: { kind: "mermaid", hash: "cdb556a797962dcc", heading: "Put rules close to the data" },
  w: 538,
  h: 156,
  nodes: [
    { id: "accounts", x: 4, y: 4, w: 160, h: 56, lines: ["accounts", "one row per account"] },
    { id: "payments", x: 354, y: 4, w: 160, h: 56, lines: ["payments", "one row per payment"] },
    { id: "rule", x: 4, y: 102, w: 140, h: 44, lines: ["Foreign key rule"] },
    { id: "check", x: 354, y: 96, w: 180, h: 56, tone: "bad", lines: ["Reject a payment", "with an unknown account"] },
  ],
  edges: [
    { from: "accounts", to: "payments", label: "account ID is referenced by", d: "M164 32 H352", lx: 259, ly: 26 },
    { from: "rule", to: "check", d: "M144 124 H352" },
  ],
  // Phones: each chain runs down; the labelled link keeps its label beside the line.
  narrow: {
    w: 340,
    h: 322,
    nodes: {
      accounts: { x: 26, y: 4, w: 180, h: 56 },
      payments: { x: 26, y: 104, w: 180, h: 56 },
      rule: { x: 26, y: 196, w: 180, h: 44 },
      check: { x: 26, y: 262, w: 180, h: 56 },
    },
    edges: [{ d: "M116 60 V102", lx: 123, ly: 86, lanchor: "start" }, { d: "M116 240 V260" }],
  },
  modes: [
    {
      id: "rule",
      label: "Foreign key",
      on: ["accounts", "payments", "rule", "check"],
      caption:
        "Payment 5001 refers to account 42, so account 42 must exist. A payment pointing to account 999, which does not exist, must fail.",
    },
  ],
};

export default spec;
