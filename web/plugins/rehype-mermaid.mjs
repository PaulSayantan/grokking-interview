import { visit } from "unist-util-visit";
import { mermaidHash } from "../src/diagrams/hash.ts";
import { anchored, byHash } from "../src/diagrams/registry.ts";
import { renderSpec } from "../src/diagrams/render/index.ts";

/**
 * rehype-mermaid — mark fenced ```mermaid code blocks so the client can render
 * them with mermaid.js, and STOP Astro's Shiki highlighter from touching them.
 *
 * Why this runs and how it composes with Shiki:
 *   Astro highlights fenced code with Shiki at build time. Shiki doesn't know
 *   the "mermaid" language, so it would emit the raw graph text as a plain
 *   <pre><code> — harmless, but we want to (a) tag it for the client island and
 *   (b) keep the ORIGINAL source text intact and easily extractable.
 *
 *   Astro's markdown AST gives us, for a fenced block, a `code` mdast node with
 *   `lang === "mermaid"`. We run as a REMARK plugin (mdast) BEFORE Shiki so we
 *   can grab the pristine source, and rewrite the node into an HTML node holding
 *   a <pre class="mermaid" data-mermaid> element whose text content is the graph
 *   definition. Shiki never sees a `code` node, so it leaves us alone.
 *
 * Client contract: the study page's island selects `pre.mermaid[data-mermaid]`,
 * reads textContent as the diagram source, lazy-loads mermaid, and renders.
 * If JS is off or mermaid fails to load, the raw definition is still shown as
 * preformatted text (graceful degradation) — never a blank box.
 */

/** Minimal HTML escaping for text placed inside <pre>. */
function escapeHtml(s) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/*
 * Hand-tailored diagram components (docs/superpowers/specs/
 * 2026-12-16-system-design-diagram-components-design.md, CONTRACT §17).
 *
 * For system-design topics, a ```mermaid block whose normalized hash matches a
 * spec in src/diagrams/ is replaced by that spec's static figure; any other
 * block keeps the <pre class="mermaid"> path, so a changed source diagram
 * falls back to Mermaid instead of showing a stale picture. Specs anchored to a
 * heading ("new" figures) are inserted into the section they belong to.
 */

/** Topic slug when the file is a system-design concepts page, else null. */
export function topicOf(file) {
  const p = String(file?.path || file?.history?.[0] || "").replace(/\\/g, "/");
  const m = p.match(/\/concepts\/system-design\/([^/]+)\.md$/);
  return m ? m[1] : null;
}

function toText(node) {
  if (!node) return "";
  if (typeof node.value === "string") return node.value;
  return (node.children || []).map(toText).join("");
}

/** Smartypants curls quotes before this plugin runs; anchors are written with straight ones. */
const plainQuotes = (s) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"');

/** Headings a "new" figure can anchor to: ## to ####. A section ends at the next heading of equal or higher rank. */
const isSection = (n) => n.type === "heading" && n.depth >= 2 && n.depth <= 4;

/** Insert a topic's heading-anchored figures; returns how many landed. */
function insertAnchored(tree, topic, file) {
  const kids = tree.children;
  const inserts = [];
  anchored(topic).forEach((spec, order) => {
    const want = plainQuotes(spec.source.heading);
    const hi = kids.findIndex((n) => isSection(n) && plainQuotes(toText(n).trim()) === want);
    if (hi < 0) {
      console.warn(`[diagrams] ${spec.id}: heading "${spec.source.heading}" not found in ${file?.path ?? topic}`);
      return;
    }
    const depth = kids[hi].depth;
    let at;
    if (spec.source.placement === "after-heading") {
      at = hi + 1;
      if (kids[at]?.type === "paragraph") at += 1; // keep the italic "Used to…" line first
    } else {
      at = kids.findIndex((n, i) => i > hi && (n.type === "thematicBreak" || (n.type === "heading" && n.depth <= depth)));
      if (at < 0) at = kids.length;
    }
    inserts.push({ at, order, node: { type: "html", value: renderSpec(spec) } });
  });
  // Splice from the back so earlier indices stay valid and same-anchor figures keep spec order.
  inserts.sort((a, b) => b.at - a.at || b.order - a.order).forEach((x) => kids.splice(x.at, 0, x.node));
  return inserts.length;
}

/** remark plugin (operates on the mdast, before Shiki highlights code). */
export default function remarkMermaid() {
  return (tree, file) => {
    const topic = topicOf(file);
    visit(tree, "code", (node) => {
      if (node.lang !== "mermaid") return;
      const src = node.value || "";
      const spec = topic ? byHash(topic, mermaidHash(src)) : undefined;
      // Replace the code node with a raw HTML node Shiki won't process.
      node.type = "html";
      node.value = spec ? renderSpec(spec) : `<pre class="mermaid" data-mermaid>${escapeHtml(src)}</pre>`;
      delete node.lang;
      delete node.meta;
    });
    if (topic) insertAnchored(tree, topic, file);
  };
}
