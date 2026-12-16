/**
 * Replaces the tenant-migration chain (concepts.md "Roll out changes and move
 * tenants safely"). A plain sequence of steps, so one mode and the stack
 * layout on phones.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/48-tenant-move",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Moving a tenant to another cell",
  source: { kind: "mermaid", hash: "829466c9d7bc77a5", heading: "Roll out changes and move tenants safely" },
  w: 690,
  h: 64,
  nodes: [
    { id: "copy", x: 8, y: 6, w: 104, h: 52, lines: ["Copy", "tenant data"] },
    { id: "writes", x: 134, y: 6, w: 140, h: 52, lines: ["Coordinate writes", "during handoff"] },
    { id: "route", x: 296, y: 6, w: 116, h: 52, lines: ["Update", "tenant routing"] },
    { id: "verify", x: 434, y: 6, w: 122, h: 52, lines: ["Verify service", "in the new cell"] },
    { id: "retire", x: 578, y: 6, w: 104, h: 52, lines: ["Retire", "the old copy"] },
  ],
  edges: [
    { from: "copy", to: "writes" },
    { from: "writes", to: "route" },
    { from: "route", to: "verify" },
    { from: "verify", to: "retire" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "all",
      label: "Steps",
      on: ["copy", "writes", "route", "verify", "retire"],
      caption:
        "Tenant migration moves a tenant and its state to another cell, for example a whale that can exhaust one cell while other cells have room. The old and new cells need an agreed write owner throughout the move.",
    },
  ],
};

export default spec;
