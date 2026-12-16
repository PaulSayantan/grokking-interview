/**
 * Replaces the backend membership state machine (concepts.md "Recovery needs
 * a state machine, not a switch"). State captions come from that section and
 * from "Active checks" (hysteresis) and its draining / slow-start paragraphs.
 */
import type { StateSpec } from "../../schema";

const spec: StateSpec = {
  id: "scalability-and-load-balancing/29-backend-states",
  topic: "scalability-and-load-balancing",
  family: "state",
  title: "Backend membership moves through states",
  source: { kind: "mermaid", hash: "a805c7623e2debef", heading: "Recovery needs a state machine, not a switch" },
  w: 690,
  h: 420,
  start: "healthy",
  intro:
    "A backend must not jump between healthy and unhealthy after single observations. Fire the events to move it through its membership states.",
  states: [
    {
      id: "healthy",
      x: 170,
      y: 20,
      w: 170,
      h: 48,
      label: "Healthy",
      tone: "ok",
      caption: "Healthy: the backend is in the eligible pool, and the algorithm can place new work on it.",
    },
    {
      id: "suspect",
      x: 170,
      y: 130,
      w: 170,
      h: 48,
      label: "Suspect",
      tone: "warn",
      caption: "Suspect: failures have started, but one failed probe does not eject the backend. It stays eligible until the threshold.",
    },
    {
      id: "unhealthy",
      x: 170,
      y: 240,
      w: 170,
      h: 48,
      label: "Unhealthy",
      tone: "bad",
      caption: "Unhealthy: the unhealthy threshold is reached, so the balancer removes the backend from the eligible pool.",
    },
    {
      id: "recovering",
      x: 170,
      y: 350,
      w: 170,
      h: 48,
      label: "Recovering",
      caption:
        "Recovering: one successful probe does not restore it immediately. A cold backend may also need a slow start before full traffic.",
    },
    {
      id: "draining",
      x: 440,
      y: 130,
      w: 170,
      h: 48,
      label: "Draining",
      caption:
        "Draining is an operator decision, not a health failure: the balancer stops assigning new work but lets in-flight requests finish.",
    },
    {
      id: "oos",
      x: 440,
      y: 240,
      w: 170,
      h: 48,
      label: "Out of service",
      caption: "Out of service: in-flight work has finished, so a rolling deployment does not cut healthy requests.",
    },
  ],
  transitions: [
    { from: "healthy", to: "suspect", event: "one or more failures", ff: 0.3, tf: 0.3, lx: 214, ly: 103, lanchor: "end" },
    { from: "suspect", to: "healthy", event: "success before threshold", ff: 0.7, tf: 0.7, lx: 296, ly: 103, lanchor: "start" },
    { from: "suspect", to: "unhealthy", event: "unhealthy threshold reached" },
    { from: "unhealthy", to: "recovering", event: "probe succeeds or ejection time ends", ff: 0.7, tf: 0.7, lx: 296, ly: 323, lanchor: "start" },
    { from: "recovering", to: "healthy", event: "healthy threshold reached", d: "M170 374 H40 V56 H168", lx: 51, ly: 215, lrot: true },
    { from: "recovering", to: "unhealthy", event: "probe fails again", ff: 0.3, tf: 0.3, lx: 214, ly: 323, lanchor: "end" },
    { from: "healthy", to: "draining", event: "deploy or scale-in begins", fromSide: "r", toSide: "t" },
    { from: "draining", to: "oos", event: "in-flight work finishes" },
  ],
  narrow: {
    w: 340,
    h: 480,
    nodes: {
      healthy: { x: 70, y: 14, w: 200, h: 44 },
      suspect: { x: 70, y: 94, w: 200, h: 44 },
      unhealthy: { x: 70, y: 174, w: 200, h: 44 },
      recovering: { x: 70, y: 254, w: 200, h: 44 },
      draining: { x: 70, y: 334, w: 200, h: 44 },
      oos: { x: 70, y: 414, w: 200, h: 44 },
    },
    transitions: [
      { ff: 0.3, tf: 0.3 },
      { ff: 0.7, tf: 0.7 },
      null,
      { ff: 0.7, tf: 0.7 },
      { fromSide: "l", toSide: "l", tf: 0.75 },
      { ff: 0.3, tf: 0.3 },
      { fromSide: "r", toSide: "r" },
      null,
    ],
  },
};

export default spec;
