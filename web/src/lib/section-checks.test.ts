/**
 * `plugins/rehype-section-checks.mjs` — the quick check's build-time placeholder
 * (Task 1.4, CONTRACT.md §15.6 "Section quick check"), exercised as BEHAVIOUR on a
 * real unified pipeline shaped like Astro's: remark-gfm, remark-rehype, rehype-slug,
 * autolink-headings (wrap), rehype-prompts, then this plugin (registered just before
 * rehype-plates, which stays last; a test below proves the two orders agree).
 *
 * Every failure mode here is silent on the page:
 *  1. A placeholder on the wrong side of a section boundary reads as the NEXT
 *     section's check.
 *  2. A count that disagrees with `tallyStops` puts "Quick check · 3" under a route
 *     row that says 2.
 *  3. A changed heading id breaks every `concepts.md#anchor` MCQ ref (§6).
 *  4. A label that promises the full tally when the island serves three.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkRehype from "remark-rehype";
import rehypeSlug from "rehype-slug";
import rehypeAutolinkHeadings from "rehype-autolink-headings";
import rehypeStringify from "rehype-stringify";
import { VFile } from "vfile";

import rehypePrompts from "../../plugins/rehype-prompts.mjs";
import rehypePlates from "../../plugins/rehype-plates.mjs";
import rehypeSectionChecks, {
  QC_MAX,
  REF_PREFIX as PLUGIN_PREFIX,
  planSections,
  qcLabel,
  topicKeyOf,
} from "../../plugins/rehype-section-checks.mjs";
import { REF_PREFIX } from "./ref-prefix";
import { sectionOwners, questionsForSection } from "./quickcheck";
import { tallyStops } from "./manifest";

const read = (p: string) => readFileSync(fileURLToPath(new URL(p, import.meta.url)), "utf8");

type Node = Record<string, any>;
type Tally = Record<string, Record<string, number>>;

const KEY = "system-design/fixture-topic";
const PATH = `/repo/web/src/content/concepts/${KEY}.md`;

const FIXTURE = [
  "Intro paragraph before any section.",
  "",
  "### Orphan before any H2",
  "",
  "Orphan text.",
  "",
  "## Alpha section",
  "",
  "Alpha text.",
  "",
  "### Alpha detail",
  "",
  "Detail text.",
  "",
  "---",
  "",
  "## Beta section",
  "",
  "Beta text.",
  "",
  "---",
  "",
  "## Gamma section",
  "",
  "Gamma text.",
  "",
  "### Gamma only-H3",
  "",
  "Deep text.",
  "",
].join("\n");

const REFS: Tally = {
  [KEY]: {
    "concepts.md#alpha-section": 2,
    "concepts.md#alpha-detail": 1, // an H3 ref -> owned by Alpha
    "concepts.md#orphan-before-any-h2": 5, // before the first H2 -> nowhere
    "concepts.md#gamma-only-h3": 13, // only via its H3 -> Gamma
    "concepts.md#no-such-anchor": 4, // unknown anchor -> nowhere
    "other.md#beta-section": 2, // wrong prefix -> nowhere
    "beta-section": 1, // no prefix -> nowhere
  },
};

const PROMPTS = {
  schema: 1,
  items: [
    { id: "fx-p001", ref: "concepts.md#alpha-detail", kind: "refute", tier: "D", prompt: "Why?", answer_shape: "A shape." },
  ],
};

function pipeline(withChecks: boolean, refs: Tally = REFS) {
  const p = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkRehype)
    .use(rehypeSlug)
    .use(rehypeAutolinkHeadings, { behavior: "wrap", properties: { className: ["heading-anchor"] } })
    .use(rehypePrompts);
  if (withChecks) p.use(rehypeSectionChecks, { refs });
  return p;
}

function file(opts: { path?: string; frontmatter?: Record<string, unknown> } = {}) {
  return new VFile({
    path: opts.path ?? PATH,
    value: FIXTURE,
    data: { astro: { frontmatter: opts.frontmatter ?? { prompts: PROMPTS } } },
  });
}

/** The hast tree after every rehype plugin, before stringify. */
async function tree(withChecks = true, refs: Tally = REFS, f = file()): Promise<Node> {
  const p = pipeline(withChecks, refs);
  return (await p.run(p.parse(f), f)) as Node;
}

async function html(withChecks = true, refs: Tally = REFS, f = file()): Promise<string> {
  const p = pipeline(withChecks, refs).use(rehypeStringify);
  return String(await p.process(f));
}

const isEl = (n: Node, tag?: string) => n?.type === "element" && (!tag || n.tagName === tag);
const classes = (n: Node): string[] => (n?.properties?.className ?? []) as string[];
const isQc = (n: Node) => isEl(n, "div") && classes(n).includes("qc");
const textOf = (n: Node): string =>
  n.type === "text" ? n.value : (n.children ?? []).map(textOf).join("");

/** The root's element children, as a readable sequence of tags / ids / markers. */
function shape(root: Node): string[] {
  return root.children
    .filter((n: Node) => isEl(n))
    .map((n: Node) => {
      if (isQc(n)) return `qc:${n.properties["data-qc-section"]}`;
      if (/^h[1-6]$/.test(n.tagName)) return `${n.tagName}#${n.properties.id}`;
      if (classes(n).includes("pd-row")) return "pd-row";
      return n.tagName;
    });
}

/** All headings, in document order, the way `render(entry).headings` lists them. */
function headingsOf(root: Node): { depth: number; slug: string; text: string }[] {
  const out: { depth: number; slug: string; text: string }[] = [];
  const walk = (n: Node) => {
    if (isEl(n) && /^h[1-6]$/.test(n.tagName)) {
      out.push({ depth: Number(n.tagName[1]), slug: n.properties.id, text: textOf(n) });
    }
    for (const c of n.children ?? []) walk(c);
  };
  walk(root);
  return out;
}

describe("placement and counts", () => {
  it("emits a placeholder at the end of each section with ≥1 question, and none for 0", async () => {
    const root = await tree();
    expect(shape(root)).toEqual([
      "p",
      "h3#orphan-before-any-h2",
      "p",
      "h2#alpha-section",
      "p",
      "h3#alpha-detail",
      "p",
      "pd-row", // rehype-prompts' row first…
      "qc:alpha-section", // …then the check, still inside Alpha…
      "hr", // …and the rule that separates the sections stays below both
      "h2#beta-section",
      "p",
      "hr", // Beta has no attributable question: no placeholder
      "h2#gamma-section",
      "p",
      "h3#gamma-only-h3",
      "p",
      "qc:gamma-section", // the last section: at the end of the article
    ]);
  });

  it("counts by the sectionOwners rule: H3 refs roll up, orphans / unknown anchors / other prefixes are dropped", async () => {
    const root = await tree();
    const qcs = root.children.filter(isQc);
    const counts = Object.fromEntries(
      qcs.map((n: Node) => [n.properties["data-qc-section"], n.properties["data-qc-count"]]),
    );
    expect(counts).toEqual({ "alpha-section": "3", "gamma-section": "13" });
  });

  it("agrees with tallyStops (the route panel) and with questionsForSection (the island)", async () => {
    const root = await tree(false);
    const headings = headingsOf(root);
    const manifest = tallyStops(headings, REFS[KEY]);
    const planned = planSections(root.children, REFS[KEY]);
    expect(planned.map((s: Node) => [s.id, s.count])).toEqual(
      manifest.stops.map((s) => [s.slug, s.questionCount]),
    );

    // A pool shaped like the tally: one question object per counted ref.
    const pool = Object.entries(REFS[KEY]).flatMap(([ref, n]) =>
      Array.from({ length: n }, (_, i) => ({ id: `${ref}-${i}`, ref })),
    );
    const owners = sectionOwners(headings);
    for (const s of planned) {
      expect(questionsForSection(pool, owners, s.id).length, s.id).toBe(s.count);
    }
  });

  it("ignores zero, negative and non-numeric tallies", () => {
    const root = {
      type: "root",
      children: [
        { type: "element", tagName: "h2", properties: { id: "a" }, children: [] },
        { type: "element", tagName: "h2", properties: { id: "b" }, children: [] },
      ],
    };
    const plan = planSections(root.children, {
      "concepts.md#a": 0,
      "concepts.md#b": -2,
      "concepts.md#c": Number.NaN,
    } as Record<string, number>);
    expect(plan.map((s: Node) => s.count)).toEqual([0, 0]);
  });

  it("an H1 neither owns questions nor ends the section above it (same as sectionOwners)", () => {
    const el = (tagName: string, id: string) => ({ type: "element", tagName, properties: { id }, children: [] });
    const kids = [el("h2", "a"), el("h1", "t"), el("h3", "a-deep"), el("h2", "b")];
    const plan = planSections(kids, { "concepts.md#a-deep": 2, "concepts.md#t": 9 });
    expect(plan).toEqual([
      { id: "a", start: 0, end: 3, count: 2 },
      { id: "b", start: 3, end: 4, count: 0 },
    ]);
    const owners = sectionOwners(kids.map((k) => ({ depth: Number(k.tagName[1]), slug: k.properties.id })));
    expect(owners.get("a-deep")).toBe("a");
    expect(owners.has("t")).toBe(false);
  });
});

describe("nothing else changes", () => {
  it("heading ids are identical with and without the plugin", async () => {
    const ids = (root: Node) => headingsOf(root).map((h) => h.slug);
    expect(ids(await tree(true))).toEqual(ids(await tree(false)));
  });

  it("the output is byte-identical once the placeholders are removed", async () => {
    const withQc = await html(true);
    const without = await html(false);
    expect(withQc).not.toBe(without);
    const stripped = withQc.replace(/<div class="qc"[\s\S]*?<\/div><\/div>\n/g, "");
    expect(stripped).toBe(without);
  });

  it("is a no-op for a topic the tally does not list", async () => {
    expect(await html(true, { "other/topic": { "concepts.md#alpha-section": 4 } })).toBe(
      await html(false),
    );
  });

  it("is a no-op when the topic cannot be derived", async () => {
    const f = () => file({ path: "/tmp/somewhere-else.md", frontmatter: {} });
    expect(await html(true, REFS, f())).toBe(await html(false, REFS, f()));
  });
});

describe("the placeholder markup is the shared contract", () => {
  it("div.qc[data-qc-section][data-qc-count] > button.qc__open[aria-expanded=false] + hidden panel", async () => {
    const out = await html(true);
    const qc = out.match(/<div class="qc"[^>]*data-qc-section="alpha-section"[\s\S]*?<\/div><\/div>/)?.[0];
    expect(qc).toBeTruthy();
    expect(qc).toContain('data-qc-count="3"');
    expect(qc).toContain("data-pagefind-ignore");
    expect(qc).toMatch(
      /<button type="button" class="qc__open" aria-expanded="false" aria-controls="qc-panel-alpha-section">/,
    );
    expect(qc).toContain('<div class="qc__panel" id="qc-panel-alpha-section" hidden></div>');
    // The accessible name is exactly the contract string (the icon spans are empty).
    const button = qc!.match(/<button[\s\S]*?<\/button>/)![0];
    expect(button.replace(/<[^>]+>/g, "")).toBe("Quick check · 3 questions");
  });

  it("the label names what the island serves: min(n, QC_MAX), singular at 1", async () => {
    expect(qcLabel(1)).toBe("Quick check · 1 question");
    expect(qcLabel(2)).toBe("Quick check · 2 questions");
    expect(qcLabel(13)).toBe(`Quick check · ${QC_MAX} questions`);
    // Gamma has 13 authored questions: the count attribute keeps the full tally.
    const out = await html(true);
    expect(out).toMatch(/data-qc-section="gamma-section" data-qc-count="13"/);
    expect(out).toContain(">Quick check · 3 questions<");
  });
});

describe("the topic key", () => {
  it("comes from the content-collection path", () => {
    expect(topicKeyOf({ path: "/a/web/src/content/concepts/system-design/caching-and-cdn.md" })).toBe(
      "system-design/caching-and-cdn",
    );
    expect(topicKeyOf({ path: "C:\\w\\web\\src\\content\\concepts\\docker\\images.md" })).toBe(
      "docker/images",
    );
  });

  it("falls back to the frontmatter sync prepends, else null", () => {
    const fm = { domain: "docker", slug: "images" };
    expect(topicKeyOf({ path: "/tmp/x.md", data: { astro: { frontmatter: fm } } })).toBe("docker/images");
    expect(topicKeyOf({ path: "/tmp/x.md", data: { astro: { frontmatter: {} } } })).toBeNull();
    expect(topicKeyOf(undefined)).toBeNull();
  });
});

describe("the plugin stays in step with the rest of the code", () => {
  it("restates REF_PREFIX and QC_MAX exactly", () => {
    expect(PLUGIN_PREFIX).toBe(REF_PREFIX);
    const island = read("../components/QuickCheck.tsx");
    expect(island).toMatch(new RegExp(`export const QC_MAX = ${QC_MAX};`));
  });

  it("is registered in astro.config.mjs after rehypePrompts and immediately before rehypePlates", () => {
    const config = read("../../astro.config.mjs");
    expect(config).toMatch(/import rehypeSectionChecks from "\.\/plugins\/rehype-section-checks\.mjs";/);
    // The `rehypePlugins: [ … ]` array, bracket-matched (an entry is itself an array).
    const open = config.indexOf("[", config.indexOf("rehypePlugins:"));
    let depth = 0;
    let close = open;
    for (let i = open; i < config.length; i++) {
      if (config[i] === "[") depth++;
      else if (config[i] === "]" && --depth === 0) {
        close = i;
        break;
      }
    }
    const entries = config
      .slice(open + 1, close)
      .split("\n")
      .map((l) => l.replace(/\/\/.*$/, "").trim())
      .filter((l) => /^[A-Za-z[]/.test(l))
      .map((l) => l.replace(/,$/, ""));
    const at = entries.indexOf("rehypeSectionChecks");
    expect(at).toBeGreaterThan(entries.indexOf("rehypePrompts"));
    expect(entries.indexOf("rehypePrompts")).toBeGreaterThan(-1);
    // rehype-plates must stay LAST (contract.test.ts); this pass sits right before it.
    expect(entries.slice(at)).toEqual(["rehypeSectionChecks", "rehypePlates"]);
  });

  it("running before or after rehype-plates gives the same output", async () => {
    const withFence = FIXTURE.replace("Alpha text.", "Alpha text.\n\n```bash\necho hi\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |");
    const f = () => new VFile({ path: PATH, value: withFence, data: { astro: { frontmatter: {} } } });
    const run = async (checksFirst: boolean) => {
      const p = unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeSlug);
      if (checksFirst) p.use(rehypeSectionChecks, { refs: REFS }).use(rehypePlates);
      else p.use(rehypePlates).use(rehypeSectionChecks, { refs: REFS });
      return String(await p.use(rehypeStringify).process(f()));
    };
    const before = await run(true);
    expect(before).toContain("Plate 01");
    expect(before).toContain('class="qc"');
    expect(before).toBe(await run(false));
  });
});
