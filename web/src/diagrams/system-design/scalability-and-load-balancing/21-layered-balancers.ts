/**
 * Replaces the provider L4 edge + L7 proxy fleet flowchart (concepts.md
 * "Choosing a Load Balancer"). Modes light one layer at a time; captions come
 * from the paragraph under the diagram. The proxy-to-fleet links share one
 * rail because every proxy can reach every fleet.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/21-layered-balancers",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "An L4 edge in front of an L7 proxy fleet",
  source: { kind: "mermaid", hash: "26f3729fa38e16eb", heading: "Choosing a Load Balancer" },
  w: 690,
  h: 184,
  nodes: [
    { id: "u", x: 4, y: 68, w: 100, h: 48, shape: "pill", lines: ["Clients"] },
    { id: "e", x: 140, y: 54, w: 160, h: 76, lines: ["Provider L4 edge", "DDoS absorption and", "flow placement"] },
    { id: "p1", x: 350, y: 10, w: 130, h: 52, lines: ["L7 proxy A"] },
    { id: "p2", x: 350, y: 122, w: 130, h: 52, lines: ["L7 proxy B"] },
    { id: "s1", x: 546, y: 10, w: 140, h: 52, lines: ["Service fleet 1"] },
    { id: "s2", x: 546, y: 122, w: 140, h: 52, lines: ["Service fleet 2"] },
  ],
  edges: [
    { from: "u", to: "e" },
    { from: "e", to: "p1", d: "M300 92 H325 V36 H348" },
    { from: "e", to: "p2", d: "M300 92 H325 V148 H348" },
    { from: "p1", to: "s1", d: "M480 36 H544" },
    { from: "p1", to: "s2", d: "M480 36 H513 V148 H544" },
    { from: "p2", to: "s1", d: "M480 148 H513 V36 H544" },
    { from: "p2", to: "s2", d: "M480 148 H544" },
  ],
  narrow: {
    w: 340,
    h: 334,
    nodes: {
      u: { x: 95, y: 6, w: 150, h: 40 },
      e: { x: 26, y: 70, w: 288, h: 72 },
      p1: { x: 26, y: 182, w: 130, h: 48 },
      p2: { x: 184, y: 182, w: 130, h: 48 },
      s1: { x: 26, y: 280, w: 130, h: 48 },
      s2: { x: 184, y: 280, w: 130, h: 48 },
    },
    edges: [
      null,
      { d: "M170 142 V162 H91 V180" },
      { d: "M170 142 V162 H249 V180" },
      { d: "M91 230 V278" },
      { d: "M91 230 V255 H249 V278" },
      { d: "M249 230 V255 H91 V278" },
      { d: "M249 230 V278" },
    ],
  },
  initial: "both",
  modes: [
    {
      id: "both",
      group: "Layer",
      label: "Both layers",
      on: ["u", "e", "p1", "p2", "s1", "s2"],
      caption:
        "Many large systems use both. This is not two load balancers doing the same job; each layer makes a different decision from different information.",
    },
    {
      id: "l4",
      group: "Layer",
      label: "L4 edge",
      on: ["u", "e", "p1", "p2"],
      caption:
        "The L4 edge absorbs DDoS traffic and spreads connections across a scaled-out L7 proxy fleet. It can route around a failed proxy.",
    },
    {
      id: "l7",
      group: "Layer",
      label: "L7 tier",
      on: ["p1", "p2", "s1", "s2"],
      caption: "The L7 tier then performs HTTP routing, authentication integration, rate limiting, and other application policy.",
    },
  ],
};

export default spec;
