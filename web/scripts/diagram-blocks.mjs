#!/usr/bin/env node
/**
 * diagram-blocks — list a system-design topic's ```mermaid blocks for spec
 * authoring (CONTRACT §17, spec §6 "Draft"): index, source line, hash, the
 * nearest ##/### heading (the H1 for blocks above the first section), whether
 * a spec already claims it, and the source text.
 *
 *   node scripts/diagram-blocks.mjs <topic> [--json] [--only 3,7-9]
 *
 * Read-only: it never writes to topics/ or src/. The hash comes from
 * src/diagrams/hash.ts itself (Node strips the types), so it always matches
 * what the build computes.
 */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { mermaidHash } from "../src/diagrams/hash.ts";

const [topic, ...rest] = process.argv.slice(2);
if (!topic) {
  console.error("usage: node scripts/diagram-blocks.mjs <topic> [--json] [--only 3,7-9]");
  process.exit(2);
}
const json = rest.includes("--json");
const onlyArg = rest[rest.indexOf("--only") + 1];
const only = new Set();
if (rest.includes("--only") && onlyArg) {
  for (const part of onlyArg.split(",")) {
    const [a, b] = part.split("-").map(Number);
    for (let i = a; i <= (b || a); i++) only.add(i);
  }
}

const root = fileURLToPath(new URL("../", import.meta.url));
const md = readFileSync(`${root}../topics/system-design/${topic}/concepts.md`, "utf8");
const specDir = `${root}src/diagrams/system-design/${topic}/`;
const claimed = new Map();
if (existsSync(specDir)) {
  for (const f of readdirSync(specDir).filter((x) => x.endsWith(".ts"))) {
    const m = readFileSync(specDir + f, "utf8").match(/hash:\s*"([0-9a-f]{16})"/);
    if (m) claimed.set(m[1], f);
  }
}

const text = (n) => (typeof n.value === "string" ? n.value : (n.children ?? []).map(text).join(""));
const tree = fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
let heading = "";
let i = 0;
const out = [];
for (const n of tree.children) {
  if (n.type === "heading" && n.depth <= 3) heading = text(n).trim();
  if (n.type === "code" && n.lang === "mermaid") {
    i += 1;
    const hash = mermaidHash(n.value);
    if (only.size && !only.has(i)) continue;
    out.push({ index: i, line: n.position.start.line, hash, heading, spec: claimed.get(hash) ?? null, source: n.value });
  }
}

if (json) console.log(JSON.stringify(out, null, 2));
else {
  for (const b of out) {
    console.log(`=== ${String(b.index).padStart(2, "0")}  L${b.line}  ${b.hash}  ${b.spec ? `[${b.spec}]` : "[no spec]"}`);
    console.log(`    heading: ${b.heading}`);
    console.log(b.source.replace(/^/gm, "    | "));
  }
}
