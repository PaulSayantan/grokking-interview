/**
 * Replaces the retrieval-request chain (concepts.md "Follow a retrieval
 * request"). One path, so one mode: a static figure in two rows joined through
 * the channel, stacked on phones. The caption quotes the embedding paragraphs
 * above the figure (the 1,536 dimensions with the prose's "might"); the RAG
 * definition under the figure is not repeated.
 */
import type { FlowSpec } from "../../schema";

const spec: FlowSpec = {
  id: "databases-sql-nosql-sharding-replication/23-retrieval",
  topic: "databases-sql-nosql-sharding-replication",
  family: "flow",
  title: "From a user question to a grounded answer",
  source: { kind: "mermaid", hash: "5e00cd4218bc310e", heading: "Follow a retrieval request" },
  w: 512,
  h: 168,
  nodes: [
    { id: "q", x: 4, y: 12, w: 124, h: 44, shape: "pill", lines: ["User question"] },
    { id: "embed", x: 160, y: 6, w: 180, h: 56, lines: ["Embedding model", "produces a query vector"] },
    { id: "search", x: 372, y: 6, w: 136, h: 56, lines: ["Search stored", "document vectors"] },
    { id: "chunks", x: 4, y: 102, w: 146, h: 56, lines: ["Retrieve suitable", "source chunks"] },
    { id: "llm", x: 182, y: 96, w: 150, h: 68, lines: ["RAG application", "uses the chunks to", "ground an answer"] },
  ],
  edges: [
    { from: "q", to: "embed", d: "M128 34 H158" },
    { from: "embed", to: "search", d: "M340 34 H370" },
    // The search result drops through the channel to the start of the second row.
    { from: "search", to: "chunks", d: "M440 62 V80 H77 V100" },
    { from: "chunks", to: "llm", d: "M150 130 H180" },
  ],
  narrow: "stack",
  modes: [
    {
      id: "path",
      label: "Retrieval",
      on: ["q", "embed", "search", "chunks", "llm"],
      caption:
        "An embedding model turns the question into a vector, a list of numbers that might contain 1,536 dimensions depending on the model. A vector-capable store then finds stored vectors close to that query vector.",
    },
  ],
};

export default spec;
