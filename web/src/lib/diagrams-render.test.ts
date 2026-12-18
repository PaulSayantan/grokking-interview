/**
 * Diagram components (CONTRACT §17): renderers, the remark plugin, and drift.
 *
 * Renderers: the static markup IS the default state of each figure, and the
 * client script only reads data-* attributes from it, so these tests pin the
 * attribute contract, determinism, escaping, and the wide/narrow pair (phones
 * get a hand-placed narrow SVG instead of a sideways-scrolling canvas).
 *
 * Plugin: a ```mermaid block is replaced only when its hash matches a spec for
 * that topic; anything else keeps the Mermaid fallback. Heading-anchored "new"
 * figures land at the end of their section.
 *
 * Drift: topics/ is the source of truth and is edited in parallel. A spec whose
 * diagram changed is REPORTED (the page falls back to Mermaid, which is safe);
 * a spec that cannot be placed at all, or is malformed, FAILS.
 */
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmFromMarkdown } from "mdast-util-gfm";
import { gfm } from "micromark-extension-gfm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import remarkMermaid, { topicOf } from "../../plugins/rehype-mermaid.mjs";
import { mermaidHash } from "../diagrams/hash";
import { SAT_NARROW, satX } from "../diagrams/math";
import { SPECS } from "../diagrams/registry";
import { renderSpec } from "../diagrams/render/index";
import { type FlowSpec, validateSpec } from "../diagrams/schema";

type Node = Record<string, any>;

const TOPICS = fileURLToPath(new URL("../../../topics/system-design/", import.meta.url));
const parse = (md: string): Node => fromMarkdown(md, { extensions: [gfm()], mdastExtensions: [gfmFromMarkdown()] });
const text = (n: Node): string => (typeof n.value === "string" ? n.value : (n.children ?? []).map(text).join(""));
const spec = (id: string) => {
  const e = SPECS.find((s) => s.spec.id === id);
  if (!e) throw new Error(`no spec ${id}`);
  return e.spec;
};
const count = (s: string, needle: string) => s.split(needle).length - 1;

/** Mermaid blocks of a topic's concepts.md, each with the nearest heading above it. */
function mermaidBlocks(topic: string): { heading: string; src: string }[] {
  const tree = parse(readFileSync(`${TOPICS}${topic}/concepts.md`, "utf8"));
  const out: { heading: string; src: string }[] = [];
  let heading = "";
  for (const n of tree.children) {
    if (n.type === "heading") heading = text(n).trim();
    if (n.type === "code" && n.lang === "mermaid") out.push({ heading, src: n.value });
  }
  return out;
}

function headings(topic: string): string[] {
  return parse(readFileSync(`${TOPICS}${topic}/concepts.md`, "utf8"))
    .children.filter((n: Node) => n.type === "heading" && n.depth >= 2 && n.depth <= 4)
    .map((n: Node) => text(n).trim());
}

/* ------------------------------------------------------------ renderers */

describe("renderers", () => {
  const topic1 = SPECS.filter((e) => e.topic === "fundamentals-and-framework");

  it("topic 1 ships four figures: the RESHADED replacement and three new ones", () => {
    expect(topic1.map((e) => e.stem)).toEqual([
      "01-reshaded-flow",
      "new-availability-nines",
      "new-latency-ladder",
      "new-saturation-curve",
    ]);
  });

  it.each(topic1.map((e) => [e.stem, e.spec] as const))("%s is deterministic and complete", (_stem, s) => {
    const html = renderSpec(s);
    expect(renderSpec(s)).toBe(html);
    expect(html.startsWith(`<figure class="dg dg-${s.family} dg-r" data-dg="${s.id}" data-family="${s.family}"`)).toBe(true);
    // One wide and one hand-placed narrow canvas; the frame flags the figure as responsive.
    expect(count(html, 'class="dg-svg dg-wide"')).toBe(1);
    expect(count(html, 'class="dg-svg dg-narrow"')).toBe(1);
    expect(html).toContain('<details class="dg-text"><summary>Text version</summary>');
    // Element ids (arrow markers) are unique across both canvases.
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("escapes every interpolated value", () => {
    const evil = { ...(spec("fundamentals-and-framework/01-reshaded-flow") as FlowSpec) };
    evil.title = `<img src=x onerror="a">&`;
    evil.nodes = evil.nodes.map((n, i) => (i ? n : { ...n, lines: ["<script>x</script>", 'say "hi"'] }));
    const html = renderSpec(evil);
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;img src=x onerror=&quot;a&quot;&gt;&amp;");
    expect(html).toContain("say &quot;hi&quot;");
  });

  it("flow: lights the initial mode and scopes markers per canvas", () => {
    const s = spec("fundamentals-and-framework/01-reshaded-flow") as FlowSpec;
    const html = renderSpec(s);
    const uid = "dg-fundamentals-and-framework-01-reshaded-flow";
    expect(html).toContain(`data-uid="${uid}"`);
    expect(html).toContain(`data-uid="${uid}-n"`);
    expect(count(html, `marker-end="url(#${uid}-a-on)"`)).toBe(s.edges.length);
    expect(count(html, `marker-end="url(#${uid}-n-a-on)"`)).toBe(s.edges.length);
    expect(count(html, 'class="dg-n is-on"')).toBe(2 * s.nodes.length);
    expect(html).toContain('data-mode="est" data-on="req est"');
  });

  it("flow: a spec without a narrow layout renders one canvas and is not flagged", () => {
    const s = { ...(spec("fundamentals-and-framework/01-reshaded-flow") as FlowSpec), narrow: undefined };
    const html = renderSpec(s);
    expect(html.startsWith('<figure class="dg dg-flow" ')).toBe(true);
    expect(count(html, "dg-narrow")).toBe(0);
  });

  it("ladder: compares carry their rows; the budget line sits under the rows", () => {
    const html = renderSpec(spec("fundamentals-and-framework/new-latency-ladder"));
    expect(html).toContain('data-cmp="budget" data-rows="13"');
    const svgs = html.match(/<svg[\s\S]*?<\/svg>/g) ?? [];
    expect(svgs).toHaveLength(2);
    for (const svg of svgs) expect(svg.indexOf('class="dg-budget"')).toBeLessThan(svg.indexOf('class="dg-row'));
    expect(html).toContain('<text class="dg-v v-human"');
  });

  it("nines: option labels are targets as written, not computed values", () => {
    const html = renderSpec(spec("fundamentals-and-framework/new-availability-nines"));
    const labels = [...html.matchAll(/<option value="[^"]+"[^>]*>([^<]+)<\/option>/g)].map((m) => m[1]);
    expect(labels).toEqual(["99%", "99.9%", "99.95%", "99.99%", "99.999%"]);
    expect(html).toContain('<output class="dg-big" data-k="total">99.70%</output>');
    expect(html).toContain('<b class="dg-big" data-k="month">43.2 min</b>');
  });

  it("saturation: each canvas carries its own plot box for the client", () => {
    const html = renderSpec(spec("fundamentals-and-framework/new-saturation-curve"));
    expect(html).toContain('data-geom="56 652 18 214"');
    expect(html).toContain(`data-geom="${SAT_NARROW.x0} ${SAT_NARROW.x1} ${SAT_NARROW.yTop} ${SAT_NARROW.yBot}"`);
    expect(html).toContain(`<circle class="dg-dot" cx="${satX(0.8).toFixed(1)}"`);
    expect(html).toContain(`<circle class="dg-dot" cx="${satX(0.8, SAT_NARROW).toFixed(1)}"`);
    // ρ stays lowercase in the control label (CSS uppercase would turn it into "Ρ").
    expect(html).toContain('Utilization <span class="dg-sym-lc">ρ</span>');
  });
});

describe("topic 2 families", () => {
  const T2 = "scalability-and-load-balancing";

  it("flow: explicit mode edges, auto routes and a single-mode flow without controls", () => {
    const s = spec(`${T2}/01-request-path`) as FlowSpec;
    const html = renderSpec(s);
    expect(html).toContain('data-mode="read" data-on="app cache data" data-edges="5 6"');
    expect(html).toContain('data-mode="sync" data-on="app data" data-edges="9"');
    // An auto-routed edge: cli right side (124) straight to dns left side, 2 px short.
    expect(html).toMatch(/<path class="dg-e is-on" d="M124 44 L146 44" data-e="0"/);
    const one = { ...s, modes: [s.modes[0]] };
    const single = renderSpec(one);
    expect(single).not.toContain('class="dg-controls"');
    expect(single).not.toContain("is-off");
    // A static figure draws neutral edges: nothing is lit, nothing animates.
    expect(single).not.toMatch(/class="dg-e[^"]*is-on/);
    expect(single).toMatch(/class="dg-e is-plain"[^>]*marker-end="url\(#[^)]*-a\)"/);
    expect(single).toMatch(/<svg class="dg-svg dg-wide"[^>]* style="--dg-w:\d+px"/);
    // Start/end points ("pill") share the box corners and centre their text.
    const two = renderSpec(spec(`${T2}/02-one-server`));
    expect(two).toContain('<rect x="4" y="10" width="92" height="44" rx="6"/>');
    expect(two).toMatch(/<text class="dg-t" x="50" y="[\d.]+" text-anchor="middle">Image<\/text>/);
    expect(two).toMatch(/<text class="dg-t" x="180" y="[\d.]+">Server 1<\/text>/);
  });

  it("flow: the stack phone layout routes skip edges through the right gutter", () => {
    const s = spec(`${T2}/01-request-path`) as FlowSpec;
    const html = renderSpec({ ...s, narrow: "stack" });
    const narrow = html.match(/<svg class="dg-svg dg-narrow"[\s\S]*?<\/svg>/)?.[0] ?? "";
    // cache → data skips queue: right side out (314), gutter 20 px past the arrow tip (336), back into data's right side.
    expect(narrow).toMatch(/d="M314 [\d.]+ L336 [\d.]+ L336 [\d.]+ L316 [\d.]+" data-e="6"/);
    expect(narrow).toContain('transform="rotate(-90');
  });

  it("sequence: numbered rows, controls, frames-free list view, lost messages", () => {
    const s = spec(`${T2}/26-active-probes`);
    const html = renderSpec(s);
    expect(html).toContain('data-family="sequence" data-step="all"');
    for (const k of ["prev", "next", "play", "all"]) expect(html).toContain(`data-seq="${k}"`);
    expect(count(html, '<g class="dg-st" data-i=')).toBe(8);
    expect(count(html, '<li class="dg-st')).toBe(8);
    expect(count(html, "dg-sq-x")).toBe(3);
    expect(html).toContain('<ol class="dg-narrow dg-steplist">');
    expect(html).toContain("All 8 steps");
  });

  it("sequence: frames label their run of steps in both views", () => {
    const s = spec(`${T2}/26-active-probes`);
    if (s.family !== "sequence") throw new Error("family");
    const html = renderSpec({ ...s, frames: [{ label: "first probe", from: 0, to: 1 }] });
    expect(html).toContain('<g class="dg-sq-frame">');
    expect(html).toContain(">FIRST PROBE</text>");
    expect(html).toContain('<li class="dg-st-frame">first probe</li>');
  });

  it("state: only transitions out of the start state are enabled", () => {
    const s = spec(`${T2}/29-backend-states`);
    if (s.family !== "state") throw new Error("family");
    const html = renderSpec(s);
    expect(html).toContain('data-state="healthy"');
    const buttons = [...html.matchAll(/<button[^>]*data-t="(\d+)"[^>]*data-from="([^"]+)"[^>]*>/g)];
    expect(buttons).toHaveLength(s.transitions.length);
    for (const b of buttons) expect(b[0].includes(" disabled"), b[0]).toBe(b[2] !== "healthy");
    expect(html).toContain("data-reset");
    // Phone layout: no edge labels (the buttons name the events).
    const narrow = html.match(/<svg class="dg-svg dg-narrow"[\s\S]*?<\/svg>/)?.[0] ?? "";
    expect(narrow).not.toContain('class="dg-el');
  });
});

/* --------------------------------------------------------------- plugin */

describe("remark plugin", () => {
  const FILE = { path: "/w/src/content/concepts/system-design/fundamentals-and-framework.md" };
  // Fixtures omit most anchor headings; the plugin warns about each, asserted once below.
  let warn: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => warn.mockRestore());
  const run = (md: string, file: Node = FILE): Node[] => {
    const tree = parse(md);
    remarkMermaid()(tree, file);
    return tree.children;
  };

  it("knows system-design concept pages only", () => {
    expect(topicOf(FILE)).toBe("fundamentals-and-framework");
    expect(topicOf({ path: "C:\\w\\src\\content\\concepts\\system-design\\x.md" })).toBe("x");
    expect(topicOf({ path: "/w/src/content/concepts/java-jvm/x.md" })).toBeNull();
    expect(topicOf({})).toBeNull();
  });

  it("replaces a matching block with its figure", () => {
    const block = mermaidBlocks("fundamentals-and-framework").find((b) => b.heading === "Detailed interview timing and RESHADED");
    expect(block, "RESHADED diagram present in the source").toBeDefined();
    const kids = run("## A\n\n```mermaid\n" + block!.src + "\n```\n");
    const html = kids.find((n) => n.type === "html")?.value ?? "";
    expect(html).toContain('data-dg="fundamentals-and-framework/01-reshaded-flow"');
    expect(html).not.toContain('pre class="mermaid"');
  });

  it("keeps the Mermaid fallback for an unmatched block, escaped", () => {
    const kids = run("```mermaid\nflowchart LR\nA[<b>] --> B\n```\n");
    expect(kids[0]).toMatchObject({ type: "html", value: '<pre class="mermaid" data-mermaid>flowchart LR\nA[&lt;b&gt;] --&gt; B</pre>' });
  });

  it("does not use specs outside system-design", () => {
    const kids = run("## Latency numbers every engineer should know\n\n```mermaid\nflowchart LR\nA --> B\n```\n", {
      path: "/w/src/content/concepts/java-jvm/x.md",
    });
    const html = kids.filter((n) => n.type === "html");
    expect(html).toHaveLength(1);
    expect(html[0].value.startsWith('<pre class="mermaid" data-mermaid>')).toBe(true);
  });

  it("warns, and inserts nothing, when an anchor heading is missing", () => {
    const kids = run("## Something else\n\nText.\n");
    expect(kids.some((n) => n.type === "html")).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('new-latency-ladder: heading "Latency numbers every engineer should know" not found'));
  });

  it("inserts anchored figures at the end of their sections", () => {
    const md = [
      "## Latency numbers every engineer should know",
      "Para one.",
      "## Availability nines and downtime math",
      "Para two.",
      "---",
      "Tail.",
      "## Latency versus throughput",
      "### A sub-heading inside the section",
      "Para three.",
      "## Next",
    ].join("\n\n");
    const kids = run(md);
    const at = (needle: string) => kids.findIndex((n) => n.type === "html" && n.value.includes(needle));
    const hd = (t: string) => kids.findIndex((n) => n.type === "heading" && text(n) === t);
    expect(at("new-latency-ladder")).toBe(hd("Availability nines and downtime math") - 1);
    // A thematic break closes the section, before the next heading.
    expect(kids[at("new-availability-nines") + 1].type).toBe("thematicBreak");
    // Sub-headings stay inside the section; the figure lands before the next H2.
    expect(at("new-saturation-curve")).toBe(hd("Next") - 1);
  });

  it("matches an anchor whose heading smartypants curled (Little’s Law)", () => {
    const file = { path: "/w/src/content/concepts/system-design/message-queues-and-async.md" };
    const kids = run("### Little’s Law and why a busy queue explodes\n\nPara.\n\n## Next\n", file);
    expect(kids.some((n) => n.type === "html" && String(n.value).includes('data-dg="message-queues-and-async/new-queue"'))).toBe(true);
  });
});

/* ---------------------------------------------------------------- drift */

describe("drift against topics/system-design", () => {
  const topics = [...new Set(SPECS.map((e) => e.topic))];

  it.each(topics)("%s: every spec is valid and placeable", (topic) => {
    expect(existsSync(`${TOPICS}${topic}/concepts.md`)).toBe(true);
    const entries = SPECS.filter((e) => e.topic === topic);
    expect(entries.flatMap((e) => validateSpec(e.spec, e.topic, e.stem))).toEqual([]);

    const hashes = entries.flatMap((e) => (e.spec.source.kind === "mermaid" ? [e.spec.source.hash] : []));
    expect(new Set(hashes).size, "two specs claim the same diagram").toBe(hashes.length);

    const heads = new Set(headings(topic));
    for (const e of entries) {
      if (e.spec.source.kind === "new") expect(heads.has(e.spec.source.heading), `${e.spec.id}: heading gone`).toBe(true);
    }

    // Stale replacements and uncovered blocks are reported, not failed: the page falls back to Mermaid.
    const blocks = mermaidBlocks(topic);
    const live = new Set(blocks.map((b) => mermaidHash(b.src)));
    for (const e of entries) {
      if (e.spec.source.kind === "mermaid" && !live.has(e.spec.source.hash)) {
        console.warn(`[diagrams] stale: ${e.spec.id} no longer matches its source diagram`);
      }
    }
    const uncovered = blocks.filter((b) => !hashes.includes(mermaidHash(b.src)));
    if (uncovered.length) console.warn(`[diagrams] ${topic}: ${uncovered.length} of ${blocks.length} Mermaid blocks have no spec yet`);
  });
});
