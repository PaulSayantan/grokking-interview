/**
 * Replaces the profile-picture upload chain (concepts.md "Move state outside
 * the application process", "A. Files and uploads → Object storage").
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "scalability-and-load-balancing/06-upload-to-s3",
  topic: "scalability-and-load-balancing",
  family: "flow",
  title: "An upload stored in S3 can be served by any node",
  source: { kind: "mermaid", hash: "7991852948afa709", heading: "Move state outside the application process" },
  w: 690,
  h: 186,
  nodes: [
    { id: "u", x: 4, y: 18, w: 196, h: 44, shape: "pill", lines: ["User uploads profile.jpg"] },
    { id: "a", x: 246, y: 14, w: 150, h: 52, lines: ["App Node A"] },
    { id: "s3", x: 480, y: 12, w: 200, h: 56, shape: "store", lines: ["Amazon S3"] },
    { id: "b", x: 480, y: 128, w: 200, h: 52, lines: ["App Node B"] },
    { id: "r", x: 224, y: 128, w: 210, h: 52, tone: "ok", lines: ["Serves the file when needed"] },
  ],
  edges: [
    { from: "u", to: "a" },
    { from: "a", to: "s3", label: "Stores file" },
    { from: "s3", to: "b", label: "File can be retrieved", lx: 572, ly: 101, lanchor: "end" },
    { from: "b", to: "r" },
  ],
  // Phones: the chain as one column.
  narrow: "stack",
  modes: [
    {
      id: "s3",
      label: "Upload",
      on: ["u", "a", "s3", "b", "r"],
      caption:
        "App Node A stores the upload in object storage such as Amazon S3, so App Node B can retrieve it later. The file is no longer tied to the lifetime of App A.",
    },
  ],
};

export default spec;
