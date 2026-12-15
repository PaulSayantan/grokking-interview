/**
 * No hard-coded font families outside the reader's font packs.
 *
 * Since the reader settings (plan 2026-12-15, Phase 1) every face belongs to a
 * pack: `public/fonts/<pack>.css` defines `--font-ui` / `--font-body` /
 * `--font-head` / `--font-mono` on `html[data-font]`, and global.css keeps
 * system fallbacks on `:root`. Inter and JetBrains Mono are no longer loaded
 * globally, so a literal `"JetBrains Mono Variable", "JetBrains Mono",
 * ui-monospace` stack fails SILENTLY: the page builds and looks almost right,
 * but it paints in the system face and ignores the reader's font choice.
 *
 * Scanned: every .astro / .ts / .tsx / .css file under src/, with comments
 * blanked (prose may name the pack whose tuning a number came from). Skipped:
 * src/data (the pack and face tables), reader-packs* and font-build* (they
 * name families by design), and tests (fixtures that assert absence).
 */
import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";

const SRC = fileURLToPath(new URL("..", import.meta.url));
const SCANNED = /\.(astro|tsx?|css)$/;

function excluded(rel: string): boolean {
  const posix = rel.split(sep).join("/");
  const base = posix.slice(posix.lastIndexOf("/") + 1);
  return (
    posix.startsWith("data/") ||
    base.startsWith("reader-packs") ||
    base.startsWith("font-build") ||
    /\.test\.tsx?$/.test(base)
  );
}

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else if (SCANNED.test(entry.name) && !excluded(relative(SRC, full))) out.push(full);
  }
  return out;
}

/** Blank comments to spaces, keeping newlines, so reported line numbers stay true. */
function blankComments(src: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, " ");
  return src
    .replace(/\/\*[\s\S]*?\*\//g, blank) // CSS, JS and JSX `{/* */}` block comments
    .replace(/<!--[\s\S]*?-->/g, blank) // HTML comments in .astro markup
    .replace(/(^|\s)\/\/.*$/gm, (m, lead: string) => lead + blank(m.slice(lead.length))); // `//` line comments
}

/** The family literals the packs replaced. */
const LITERALS: readonly [string, RegExp][] = [
  ["JetBrains Mono", /JetBrains\s+Mono/],
  ["Inter Variable", /Inter\s+Variable/],
  ['a quoted "Inter"', /["'`]Inter["'`]/],
  ["Inter in a font declaration", /\b(?:font-family|font|fontFamily)\s*:[^;{}\n]*\bInter\b(?![-\w])/],
  ["Inter heading a fallback stack", /\bInter\s*,\s*(?:["']|ui-|system-ui|-apple-system|sans-serif)/],
];

/** `line: text — what` for every literal in `src` (comments ignored). */
function literalHits(src: string): string[] {
  const hits: string[] = [];
  blankComments(src)
    .split("\n")
    .forEach((line, i) => {
      for (const [what, re] of LITERALS) {
        if (re.test(line)) hits.push(`${i + 1}: ${line.trim()} — ${what}`);
      }
    });
  return hits;
}

describe("the literal detector", () => {
  it("catches the stacks it was written against", () => {
    for (const bad of [
      'font: 500 11px/1 "JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace;',
      "--x-mono: 'JetBrains Mono', monospace;",
      'font-family: "Inter Variable", sans-serif;',
      "font-family: Inter, ui-sans-serif, sans-serif;",
      'fontFamily: "Inter",',
      '  Inter, "Segoe UI", sans-serif;',
    ]) {
      expect(literalHits(bad), bad).not.toEqual([]);
    }
  });

  it("ignores comments, the C2 variables and words that merely contain the name", () => {
    for (const ok of [
      "/* 16px for\n   Inter, 17px for Lexend */",
      "  // labels clip once Inter, the old face, swaps in",
      "<!-- Inter, the old face -->",
      "const io = new IntersectionObserver(cb);",
      "Inter-service traffic never needs `ports:`",
      "font: 500 11px/1 var(--font-mono);",
      'url("https://example.com/a.css"); font-family: var(--font-ui);',
    ]) {
      expect(literalHits(ok), ok).toEqual([]);
    }
  });
});

describe("no hard-coded font families under src/", () => {
  const files = walk(SRC);

  it("scans the layout, the shell components and every page", () => {
    const rels = files.map((f) => relative(SRC, f).split(sep).join("/"));
    expect(rels.length).toBeGreaterThan(40);
    for (const must of [
      "layouts/BaseLayout.astro",
      "components/AppRail.astro",
      "components/CommandPalette.tsx",
      "pages/study/[domain]/[slug].astro",
      "styles/global.css",
      "lib/reader.ts",
    ]) {
      expect(rels, `${must} is not scanned`).toContain(must);
    }
    expect(rels.some((r) => r.startsWith("data/") || r.includes("reader-packs"))).toBe(false);
  });

  it("names no Inter / JetBrains Mono family: use var(--font-ui|body|head|mono)", () => {
    const hits = files.flatMap((f) =>
      literalHits(readFileSync(f, "utf8")).map((h) => `${relative(SRC, f)}:${h}`),
    );
    expect(hits).toEqual([]);
  });
});
