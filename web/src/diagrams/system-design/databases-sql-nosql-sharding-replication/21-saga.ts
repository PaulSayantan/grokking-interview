/**
 * Replaces the saga flowchart (concepts.md "Saga: commit local steps and
 * compensate business effects"). Yes exits right to the finished order; No
 * runs down into the compensation chain. Captions use the section's opening
 * and the shop's numbered saga (stock 1 -> 0, ₹30, release 0 -> 1, retry and
 * reconcile). Phones: the Yes outcome sits under the question, offset right.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/21-saga",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "A saga commits locally and compensates on failure",
  source: {
    kind: "mermaid",
    hash: "8dc7587e5fceaede",
    heading: "Saga: commit local steps and compensate business effects",
  },
  w: 394,
  h: 254,
  nodes: [
    { id: "reserve", x: 10, y: 6, w: 160, h: 56, lines: ["Local transaction", "reserve stock"] },
    { id: "pay", x: 5, y: 96, w: 170, h: 52, shape: "decision", lines: ["Payment succeeds?"] },
    { id: "finish", x: 220, y: 100, w: 160, h: 44, tone: "ok", lines: ["Complete the order"] },
    { id: "comp", x: 20, y: 192, w: 140, h: 56, tone: "warn", lines: ["Compensation", "release stock"] },
    { id: "retry", x: 210, y: 192, w: 180, h: 56, lines: ["Retry or reconcile", "compensation if needed"] },
  ],
  edges: [
    { from: "reserve", to: "pay", d: "M90 62 V94" },
    { from: "pay", to: "finish", label: "Yes", d: "M175 122 H218", lx: 197, ly: 115 },
    { from: "pay", to: "comp", label: "No", d: "M90 148 V190", lx: 97, ly: 173, lanchor: "start" },
    { from: "comp", to: "retry", d: "M160 220 H208" },
  ],
  narrow: {
    w: 340,
    h: 384,
    nodes: {
      reserve: { x: 26, y: 4, w: 160, h: 56 },
      pay: { x: 21, y: 90, w: 170, h: 52 },
      finish: { x: 150, y: 166, w: 164, h: 44 },
      comp: { x: 26, y: 238, w: 140, h: 56 },
      retry: { x: 26, y: 322, w: 180, h: 56 },
    },
    edges: [
      { d: "M106 60 V88" },
      { d: "M191 116 H232 V164", lx: 211, ly: 110 },
      { d: "M60 142 V236", lx: 67, ly: 192, lanchor: "start" },
      { d: "M96 294 V320" },
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "Payment",
      label: "Both outcomes",
      on: ["reserve", "pay", "finish", "comp", "retry"],
      caption:
        "A saga breaks a business operation into local transactions. If a later step fails, earlier steps have compensating actions.",
    },
    {
      id: "yes",
      group: "Payment",
      label: "Payment succeeds",
      on: ["reserve", "pay", "finish"],
      caption:
        "Reserve the mug, so available stock goes from 1 to 0, then ask the payment service to charge ₹30. When the charge succeeds, the order completes.",
    },
    {
      id: "no",
      group: "Payment",
      label: "Payment fails",
      on: ["reserve", "pay", "comp", "retry"],
      caption:
        "If charging fails, release the reservation: stock goes from 0 back to 1. A compensation is a new business action, not a magical rollback of history, so if releasing fails, retain work to retry and reconcile.",
    },
  ],
};

export default spec;
