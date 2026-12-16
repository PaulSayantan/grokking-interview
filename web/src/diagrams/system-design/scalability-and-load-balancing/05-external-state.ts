/**
 * Replaces the external-state architecture (concepts.md "Move state outside
 * the application process"). Each mode follows one kind of state to its store;
 * captions come from the section's A/B/C passages and the diagram's labels.
 *
 * Every app node reaches every store (12 edges). They are drawn as S-curves
 * from a port per store on the app to a port per app on the store, so no two
 * edges share a segment and the three lit curves of a mode read cleanly.
 */
import type { Box, FlowEdge, FlowNode, FlowSpec } from "../../schema";

const APPS = ["a", "b", "c"] as const;
const STORES = ["r", "s3", "q", "db"] as const;
const r1 = (n: number) => Math.round(n * 10) / 10;

const WIDE: Record<string, Box> = {
  cli: { x: 285, y: 4, w: 120, h: 40 },
  lb: { x: 255, y: 68, w: 180, h: 48 },
  a: { x: 95, y: 150, w: 150, h: 48 },
  b: { x: 270, y: 150, w: 150, h: 48 },
  c: { x: 445, y: 150, w: 150, h: 48 },
  r: { x: 9, y: 306, w: 150, h: 56 },
  s3: { x: 183, y: 306, w: 150, h: 56 },
  q: { x: 357, y: 306, w: 150, h: 56 },
  db: { x: 531, y: 306, w: 150, h: 56 },
};

// Phones: stores in a column on the left, app nodes in a column on the right,
// the client and balancer across the top; B and C take the right gutter.
const NARROW: Record<string, Box> = {
  cli: { x: 30, y: 8, w: 96, h: 40 },
  lb: { x: 190, y: 4, w: 124, h: 48 },
  a: { x: 214, y: 78, w: 100, h: 52 },
  b: { x: 214, y: 152, w: 100, h: 52 },
  c: { x: 214, y: 226, w: 100, h: 52 },
  r: { x: 4, y: 70, w: 146, h: 52 },
  s3: { x: 4, y: 144, w: 146, h: 52 },
  q: { x: 4, y: 218, w: 146, h: 52 },
  db: { x: 4, y: 292, w: 146, h: 52 },
};

/** Wide: app bottom (port j of 4) down to store top (port i of 3), stopping 2 px short. */
function fanDown(i: number, j: number): string {
  const A = WIDE[APPS[i]];
  const S = WIDE[STORES[j]];
  const x0 = r1(A.x + (A.w * (j + 1)) / 5);
  const y0 = A.y + A.h;
  const x1 = r1(S.x + (S.w * (i + 1)) / 4);
  const m = r1((y0 + S.y) / 2);
  return `M${x0} ${y0} C${x0} ${m} ${x1} ${m} ${x1} ${S.y - 2}`;
}

/** Narrow: app left side (port j of 4) across to store right side (port i of 3). */
function fanLeft(i: number, j: number): string {
  const A = NARROW[APPS[i]];
  const S = NARROW[STORES[j]];
  const y0 = r1(A.y + (A.h * (j + 1)) / 5);
  const y1 = r1(S.y + (S.h * (i + 1)) / 4);
  const m = r1((A.x + S.x + S.w) / 2);
  return `M${A.x} ${y0} C${m} ${y0} ${m} ${y1} ${S.x + S.w + 2} ${y1}`;
}

const LINES: Record<string, Pick<FlowNode, "lines" | "shape">> = {
  cli: { lines: ["Client"], shape: "pill" },
  lb: { lines: ["Load balancer"] },
  a: { lines: ["App Node A"] },
  b: { lines: ["App Node B"] },
  c: { lines: ["App Node C"] },
  r: { lines: ["Redis / DynamoDB", "shared sessions"], shape: "store" },
  s3: { lines: ["S3", "files and uploads"], shape: "store" },
  q: { lines: ["SQS / Kafka", "background jobs"], shape: "store" },
  db: { lines: ["Database", "application data"], shape: "store" },
};

// Same order as the Mermaid source: client, balancer, then the stores one at a time.
const fan: FlowEdge[] = STORES.flatMap((st, j) => APPS.map((ap, i) => ({ from: ap, to: st, d: fanDown(i, j) })));
const fanNarrow = STORES.flatMap((_st, j) => APPS.map((_ap, i) => ({ d: fanLeft(i, j) })));

const tier = ["cli", "lb", "a", "b", "c"];

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/05-external-state",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "Every app node reaches the same external state",
  source: { kind: "mermaid", hash: "acd8c5a7b452a685", heading: "Move state outside the application process" },
  w: 690,
  h: 368,
  nodes: Object.entries(WIDE).map(([id, b]) => ({ id, ...b, ...LINES[id] })),
  edges: [
    { from: "cli", to: "lb" },
    { from: "lb", to: "a", fromSide: "b", toSide: "t", ff: 0.3 },
    { from: "lb", to: "b" },
    { from: "lb", to: "c", fromSide: "b", toSide: "t", ff: 0.7 },
    ...fan,
  ],
  narrow: {
    w: 340,
    h: 350,
    nodes: NARROW,
    edges: [
      { d: "M126 28 H188" },
      { d: "M264 52 V76" },
      { d: "M314 28 H332 V178 H316" },
      { d: "M314 28 H332 V252 H316" },
      ...fanNarrow,
    ],
  },
  initial: "all",
  modes: [
    {
      id: "all",
      group: "State",
      label: "All state",
      on: [...tier, ...STORES],
      caption:
        "Store uploads, jobs, and sessions in systems that other nodes can reach. Every app node behind the load balancer uses the same external stores.",
    },
    {
      id: "sessions",
      group: "State",
      label: "Sessions",
      on: [...tier, "r"],
      caption:
        "Shared sessions go to Redis, Memcached, or DynamoDB instead of one node's memory. When the next request reaches another node, it retrieves the same session.",
    },
    {
      id: "files",
      group: "State",
      label: "Files",
      on: [...tier, "s3"],
      caption:
        "Files and uploads go to object storage such as S3, so any application node can retrieve them. The file is no longer tied to the lifetime of one node.",
    },
    {
      id: "jobs",
      group: "State",
      label: "Jobs",
      on: [...tier, "q"],
      caption:
        "In-flight jobs go to a message broker such as SQS or Kafka, and another worker can process them. A job held only in a worker's memory could be lost if that worker crashes.",
    },
    {
      id: "data",
      group: "State",
      label: "Data",
      on: [...tier, "db"],
      caption: "Application data lives in the database that every app node shares, not on any one node.",
    },
  ],
  text: [
    "Client → Load balancer → App Node A, B or C",
    "Every app node → Redis / DynamoDB: shared sessions",
    "Every app node → S3: files and uploads",
    "Every app node → SQS / Kafka: background jobs",
    "Every app node → Database: application data",
  ],
};

export default spec;
