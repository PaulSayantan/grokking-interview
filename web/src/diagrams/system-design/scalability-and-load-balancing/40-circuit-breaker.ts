/**
 * Replaces the circuit-breaker state machine (concepts.md "Stop adding work
 * to a failing dependency"). State and transition captions come from that
 * section's inventory-service example and its closed / open / half-open
 * paragraph.
 */
import type { StateSpec } from "../../schema";

const spec: StateSpec = {
  id: "scalability-and-load-balancing/40-circuit-breaker",
  topic: "scalability-and-load-balancing",
  family: "state",
  title: "A circuit breaker stops adding work to a failing dependency",
  source: { kind: "mermaid", hash: "074f44cfb9f06ede", heading: "Stop adding work to a failing dependency" },
  w: 620,
  h: 270,
  start: "closed",
  intro:
    "Suppose an inventory service starts timing out, and each waiting call ties up a thread or connection slot. A circuit breaker watches those failures; fire the events to move it between states.",
  states: [
    {
      id: "closed",
      x: 60,
      y: 30,
      w: 170,
      h: 56,
      label: "Closed",
      detail: "normal calls",
      tone: "ok",
      caption: "A closed breaker allows normal calls while it watches for failures.",
    },
    {
      id: "open",
      x: 420,
      y: 30,
      w: 170,
      h: 56,
      label: "Open",
      detail: "fail fast or fallback",
      tone: "bad",
      caption:
        "An open breaker fails new calls fast or serves a fallback. Failing fast reduces the time new calls spend holding resources; in-flight calls still need timeouts or cancellation.",
    },
    {
      id: "half",
      x: 240,
      y: 200,
      w: 170,
      h: 56,
      label: "Half-open",
      detail: "a few trial calls",
      tone: "warn",
      caption: "A half-open breaker admits a few trial calls to test recovery.",
    },
  ],
  transitions: [
    { from: "closed", to: "open", event: "failure threshold reached" },
    { from: "open", to: "half", event: "cooldown ends", fromSide: "b", toSide: "r" },
    {
      from: "half",
      to: "closed",
      event: "trial calls succeed",
      fromSide: "l",
      toSide: "b",
      lx: 138,
      ly: 162,
      lanchor: "end",
      caption: "The trial calls succeed, so the breaker closes and allows normal calls again.",
    },
    {
      from: "half",
      to: "open",
      event: "trial calls fail",
      fromSide: "t",
      toSide: "l",
      ff: 0.85,
      tf: 0.8,
      caption:
        "The trial calls fail, so the breaker opens again. A breaker that opens too readily or never tests recovery can block a healthy dependency.",
    },
  ],
  narrow: {
    w: 340,
    h: 284,
    nodes: {
      closed: { x: 70, y: 24, w: 200, h: 56 },
      open: { x: 70, y: 120, w: 200, h: 56 },
      half: { x: 70, y: 216, w: 200, h: 56 },
    },
    transitions: [null, { ff: 0.3, tf: 0.3 }, { fromSide: "r", toSide: "r" }, { ff: 0.7, tf: 0.7 }],
  },
};

export default spec;
