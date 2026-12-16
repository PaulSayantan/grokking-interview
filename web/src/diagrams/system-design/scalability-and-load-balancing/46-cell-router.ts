/**
 * Replaces the cell-routing flowchart (concepts.md "Cell-based
 * architecture"). Modes: the whole system, routing tenant 417, the placement
 * plane, and Cell 2 failing. 2,000 tenants, 20 cells and 100 tenants per cell
 * are the section's own example numbers.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/46-cell-router",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "A thin cell router sends each tenant to its cell",
  source: { kind: "mermaid", hash: "025508a8177f1b58", heading: "Cell-based architecture" },
  w: 690,
  h: 284,
  nodes: [
    { id: "t", x: 4, y: 14, w: 140, h: 48, shape: "pill", lines: ["Request", "from tenant 417"] },
    { id: "r", x: 196, y: 14, w: 140, h: 48, lines: ["Cell router"] },
    { id: "c1", x: 35, y: 130, w: 130, h: 68, lines: ["Cell 1", "its own app", "and data"] },
    { id: "c2", x: 201, y: 130, w: 130, h: 68, lines: ["Cell 2", "its own app", "and data"] },
    { id: "c20", x: 367, y: 130, w: 130, h: 68, lines: ["Cell 20", "its own app", "and data"] },
    { id: "f", x: 151, y: 226, w: 230, h: 52, tone: "bad", lines: ["If only Cell 2 fails,", "up to 100 tenants are affected"] },
    { id: "s", x: 540, y: 140, w: 146, h: 48, shape: "store", lines: ["Placement store"] },
    { id: "p", x: 540, y: 226, w: 146, h: 52, lines: ["Placement", "control plane"] },
  ],
  edges: [
    { from: "t", to: "r" },
    { from: "r", to: "c2", label: "Tenant 417 maps here", lx: 273, ly: 108, lanchor: "start" },
    { from: "r", to: "c1", d: "M224 62 V80 H100 V128" },
    { from: "r", to: "c20", d: "M308 62 V80 H432 V128" },
    { from: "p", to: "s" },
    { from: "s", to: "r", label: "Publish placement snapshots", dashed: true, fromSide: "t", toSide: "r" },
    { from: "c2", to: "f", dashed: true },
  ],
  // Phones: placement above the router, cells in one row, the impact note under Cell 2.
  narrow: {
    w: 340,
    h: 444,
    nodes: {
      t: { x: 4, y: 4, w: 130, h: 48 },
      p: { x: 156, y: 4, w: 158, h: 48 },
      s: { x: 150, y: 76, w: 164, h: 48 },
      r: { x: 100, y: 172, w: 140, h: 48 },
      c1: { x: 4, y: 288, w: 94, h: 68 },
      c2: { x: 123, y: 288, w: 94, h: 68 },
      c20: { x: 242, y: 288, w: 94, h: 68 },
      f: { x: 55, y: 386, w: 230, h: 52 },
    },
    edges: [
      { d: "M110 52 V170" },
      { d: "M170 220 V286", lx: 177, ly: 258, lanchor: "start" },
      { d: "M100 196 H13 V286" },
      { d: "M240 196 H327 V286" },
      { d: "M235 52 V74" },
      { d: "M160 124 V170", lx: 167, ly: 152, lanchor: "start" },
      { d: "M170 356 V384" },
    ],
  },
  modes: [
    {
      id: "all",
      group: "Show",
      label: "Whole system",
      on: ["t", "r", "c1", "c2", "c20", "f", "s", "p"],
      caption:
        "Each cell has its own compute and data and serves an assigned set of tenants or keys. The cell router maps a key such as tenant ID to the right cell.",
    },
    {
      id: "route",
      group: "Show",
      label: "Route tenant 417",
      on: ["t", "r", "c2"],
      edges: [0, 1],
      caption:
        "Tenant 417 maps to Cell 2. Keep the router thin: each request needs the mapping, but the router should have little logic and should avoid depending on the cell's database.",
    },
    {
      id: "placement",
      group: "Show",
      label: "Placement",
      on: ["p", "s", "r"],
      edges: [4, 5],
      caption:
        "A separate control plane creates cells, updates assignments in a placement store, and moves tenants. Routers can keep serving with previously loaded placement snapshots when the control plane is impaired.",
    },
    {
      id: "fail",
      group: "Show",
      label: "Cell 2 fails",
      on: ["c2", "f"],
      edges: [6],
      caption:
        "The platform divides 2,000 tenants into 20 cells of 100 tenants each. If only Cell 2 fails, up to 100 tenants, or 5%, are affected.",
    },
  ],
  text: [
    "Request from tenant 417 → Cell router",
    "Cell router → Cell 2 with its own app and data (Tenant 417 maps here)",
    "Cell router → Cell 1 with its own app and data",
    "Cell router → Cell 20 with its own app and data",
    "Placement control plane → Placement store",
    "Placement store → Cell router (Publish placement snapshots, dashed)",
    "Cell 2 → If only Cell 2 fails, up to 100 tenants are affected",
  ],
};

export default spec;
