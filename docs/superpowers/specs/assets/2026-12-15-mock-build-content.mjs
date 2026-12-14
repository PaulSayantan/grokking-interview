// Builds shared-content.js for the redesign mocks from REAL repo content.
// Usage: node /tmp/gi-mock/build.mjs <repoRoot> <outDir>
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";

const [repo, outDir] = process.argv.slice(2);
const require = createRequire(path.join(repo, "web/package.json"));
const { marked } = require("marked");
const yaml = require("js-yaml");

const T = path.join(repo, "topics/system-design/scalability-and-load-balancing");
const lines = fs.readFileSync(path.join(T, "concepts.md"), "utf8").split("\n");
const all = lines.join("\n");

const sections = [...all.matchAll(/^## (.+)$/gm)].map((m) => m[1]);
let md = lines.slice(2, 215).join("\n"); // skip H1; stop before "How Amdahl's Law affects server capacity"

let figN = 0;
md = md.replace(/```mermaid\n([\s\S]*?)```/g, (_, src) => {
  figN++;
  if (figN === 1) {
    const labels = [...src.matchAll(/\["([^"]+)"\]/g)].map((m) => m[1]);
    const chain = labels.map((l) => `<span class="fig-node">${l}</span>`).join('<span class="fig-arrow">↓</span>');
    return `\n<figure class="fig"><div class="fig-chain">${chain}</div><figcaption>Figure 1 · The request path, in the order traffic meets each mechanism</figcaption></figure>\n`;
  }
  const caption = figN === 2 ? "One server · 2,000 QPS" : "Four servers · 8,000 QPS ideal linear capacity";
  const n = figN === 2 ? 1 : 4;
  const boxes = Array.from({ length: n }, (_, i) => `<span class="fig-node">Server ${i + 1}<b>2,000 QPS</b></span>`).join("");
  return `\n<figure class="fig"><div class="fig-grid">${boxes}</div><figcaption>Figure ${figN} · ${caption}</figcaption></figure>\n`;
});

const slug = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, "").trim().replace(/\s+/g, "-");
let html = marked.parse(md, { gfm: true });
const h3s = [];
html = html.replace(/<h([23])>(.*?)<\/h\1>/g, (_, lvl, inner) => {
  const text = inner.replace(/<[^>]+>/g, "");
  if (lvl === "3") h3s.push(text);
  return `<h${lvl} id="${slug(text)}">${inner}</h${lvl}>`;
});
// First italic-only paragraph = the clarity "think prompt"
html = html.replace(/<p><em>(.*?)<\/em><\/p>/, '<aside class="think"><span class="think-label">Think first</span><p>$1</p></aside>');

const q = yaml.load(fs.readFileSync(path.join(T, "questions.yaml"), "utf8")).questions;
const mcq = q.find((x) => x.id.endsWith("-002"));
const words = md.replace(/<[^>]+>/g, " ").split(/\s+/).filter(Boolean).length;

const data = {
  domain: "System Design",
  topic: "Scalability and Load Balancing",
  sections,
  h3s,
  questionCount: q.length,
  articleHtml: html,
  words,
  mcq: { id: mcq.id, difficulty: mcq.difficulty, question: mcq.question.trim(), options: mcq.options, answer: mcq.answer, explanation: mcq.explanation.trim().replace(/\n/g, " ") },
};
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "shared-content.js"), "window.GI = " + JSON.stringify(data) + ";\n");
console.log(JSON.stringify({ sections: sections.length, h3s, words, bytes: html.length, questionCount: q.length }));
