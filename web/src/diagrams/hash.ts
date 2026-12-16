/**
 * Identity of a Mermaid diagram in `concepts.md`, so a hand-tailored spec can
 * claim exactly one source diagram and stop matching the moment it changes.
 *
 * Normalization ignores whitespace-only edits (line endings, indentation,
 * blank lines) and keeps everything else, so any content change invalidates
 * the spec and the page falls back to Mermaid (spec §5).
 *
 * Build-time only (node:crypto): the client never imports this module.
 */
import { createHash } from "node:crypto";

export function normalizeMermaid(src: string): string {
  return src
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

/** First 16 hex chars of SHA-256 over the normalized source. */
export function mermaidHash(src: string): string {
  return createHash("sha256").update(normalizeMermaid(src)).digest("hex").slice(0, 16);
}
