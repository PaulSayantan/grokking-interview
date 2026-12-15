/**
 * /catalog and its domain panel (`DomainCard.astro`) on Direction C "Command"
 * (CONTRACT.md §15.14, plan Task 3.2).
 *
 * RE-BASELINED for Phase 3. This file used to guard A11Y-4 on the instrument card:
 * a TRACK COLOUR (`--ins-ch`) could be the card's 2px top rule and its bar fill but
 * never its text, because the card sat on `--ins-row-bg` (plane-1) where the Craft &
 * Data channel measured 4.49:1. Its three groups were the `--ins-ch`-never-as-text
 * shape, the two ink strings (`.mastery-pct`, `.browse`) with their fallbacks, and the
 * channel-on-plane-1 arithmetic read out of catalog.astro's `.ins` token block.
 * Phase 3 retired the whole premise: the panel wears NO track colour (one orange,
 * §15.2), and catalog.astro no longer declares an `.ins` block to read. Named
 * re-baselines, old -> new:
 *  - "no `color:` in the card is the channel"        -> no `--ins-*` read and no `.ins`
 *    class in either file (the channel is gone, not just kept off text);
 *  - "the channel carries the track as the rule and the bar fill" -> every `var()`
 *    resolves to a global token (§8), the shell, depth.css or the page's own `--cg-*`,
 *    and no colour literal appears in either style block;
 *  - "the two strings are ink with a token fallback"  -> every text colour on the panel
 *    is `--color-text`, `--color-text-muted` or `--color-primary` (never
 *    `--color-text-faint`, which is AA on the canvas only);
 *  - "the numbers behind rule 9, on plane-1"           -> the same WCAG arithmetic, run
 *    for those three tokens on the grounds the panel paints (`--color-surface`, its
 *    `--color-surface-2` hover, the coming-soon `--color-bg-2`), in both themes.
 * Added for the C page: the honesty gate and idempotent hydration of the mastery
 * summary, the depth placements and the location rule, the anchors the page and its
 * panels link to, the exact totals, and the 44px group targets.
 *
 * CONVERTED in Task 3.4: the two per-file tests "<file>: reads no --ins-* token and
 * wears no .ins class" (catalog.astro, DomainCard.astro) left this file for the
 * tree-wide "no instrument residue" guard in `marketing-residue.test.ts`, which
 * covers both files and every other live source.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TRACKS } from "./channels";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const card = read("../components/DomainCard.astro");
const catalog = read("../pages/catalog.astro");
const domainPage = read("../pages/domain/[domain].astro");
const globalCss = read("../styles/global.css").replace(/\/\*[\s\S]*?\*\//g, "");
const depthCss = read("../styles/depth.css");
const baseLayout = read("../layouts/BaseLayout.astro");

/** Block comments, Astro `{/* … *\/}` comments and line comments, removed. */
const strip = (src: string) =>
  src
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
/** Every `<style …>` block's body, comments stripped. */
const styles = (src: string) =>
  [...strip(src).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
/** The page's bundled `<script>` (the hydrator), comments stripped. */
const script = (src: string) =>
  [...strip(src).matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");
/** `{ selector, body }` for every innermost rule (an `@media` wrapper is skipped). */
const rules = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

const files = { "catalog.astro": catalog, "DomainCard.astro": card } as const;
const cardCss = styles(card);
const pageCss = styles(catalog);
const hydrator = script(catalog);

// --- WCAG arithmetic (the same functions tokens-contrast.test.ts uses) ------

function hex(h: string): number[] {
  const s = h.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
}
function luminance([r, g, b]: number[]): number {
  const [R, G, B] = [r, g, b].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(hex(a)), luminance(hex(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
function themeBlock(selector: string): Map<string, string> {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = globalCss.match(new RegExp(`^${esc}\\s*\\{([^}]*)\\}`, "m"));
  if (!m) throw new Error(`theme block not found in global.css: ${selector}`);
  return new Map([...m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((x) => [x[1], x[2].trim()]));
}
const THEMES = {
  dark: themeBlock(':root,\n[data-theme="dark"]'),
  light: themeBlock('[data-theme="light"]'),
} as const;
function color(theme: keyof typeof THEMES, name: string): string {
  const v = THEMES[theme].get(name);
  expect(v, `${name} must be a 6-digit hex in the ${theme} block`).toMatch(/^#[0-9a-fA-F]{6}$/);
  return v!;
}

// --- 1. one orange, global tokens only ------------------------------------
// (The "no instrument residue" pair that opened this group moved to the tree-wide
// guard, `marketing-residue.test.ts`, in Task 3.4.)

describe("/catalog and DomainCard: one orange, global tokens only (§15.2)", () => {
  it("every page and panel selector names .catalog-page (no rule can leak to another page)", () => {
    for (const css of [pageCss, cardCss]) {
      expect(rules(css).length, "the rule scan found nothing to check").toBeGreaterThan(10);
      for (const r of rules(css)) {
        for (const part of r.selector.split(",")) {
          expect(part, `unscoped selector: ${part.trim()}`).toContain(".catalog-page");
        }
      }
    }
  });

  it("every var() resolves to a global token, the shell, depth.css or the page's own --cg-*", () => {
    const declared = new Set<string>();
    for (const src of [globalCss, depthCss, baseLayout, pageCss, cardCss]) {
      for (const m of src.matchAll(/(--[\w-]+)\s*:/g)) declared.add(m[1]);
    }
    // The meter's two widths are written by the hydrator (and read with a 0% fallback).
    for (const m of hydrator.matchAll(/setProperty\("(--[\w-]+)"/g)) declared.add(m[1]);
    expect(declared.has("--cg-m") && declared.has("--cg-p")).toBe(true);
    for (const css of [pageCss, cardCss]) {
      for (const m of css.matchAll(/var\(\s*(--[\w-]+)/g)) {
        expect(declared.has(m[1]), `${m[1]} is declared nowhere`).toBe(true);
      }
    }
  });

  it("no colour literal in either style block: tokens only, so both themes apply", () => {
    for (const css of [pageCss, cardCss]) {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/\b(?:rgba?|hsla?)\(/);
    }
  });

  it("the panel's text colours are the three AA text tokens, never --color-text-faint", () => {
    const used = new Set(
      [...cardCss.matchAll(/(?:^|[;{\s])color:\s*var\((--[\w-]+)/g)].map((m) => m[1]),
    );
    expect([...used].sort()).toEqual(["--color-primary", "--color-text", "--color-text-muted"]);
    expect(cardCss + pageCss).not.toContain("--color-text-faint");
  });

  for (const theme of ["dark", "light"] as const) {
    it(`${theme}: each of them clears 4.5:1 on every ground the panel paints`, () => {
      for (const ground of ["--color-surface", "--color-surface-2", "--color-bg-2"]) {
        for (const text of ["--color-text", "--color-text-muted", "--color-primary"]) {
          const ratio = contrast(color(theme, text), color(theme, ground));
          expect(ratio, `${text} on ${ground} in ${theme}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });
  }
});

// --- 2. the honesty gate and idempotent hydration --------------------------

describe("the mastery summary claims nothing it cannot compute (§13.2, §15.5)", () => {
  it("ships the unknown state: an em dash, an empty detail and an empty screen-reader line", () => {
    expect(card).toMatch(/data-cg-mastery data-state="unknown"/);
    expect(card).toMatch(/data-cg-mastered>—</);
    expect(card).toMatch(/data-cg-detail><\/span>/);
    expect(card).toMatch(/data-cg-sr><\/span>/);
  });

  it("hides the meter until the store has a record (an empty bar would read as 0)", () => {
    expect(card).toMatch(/class="cg-meter" aria-hidden="true"/);
    expect(cardCss).toMatch(
      /\[data-state="unknown"\] \.cg-meter,\s*\.catalog-page \.cg-mastery\[data-state="none"\] \.cg-meter \{\s*visibility: hidden;/,
    );
  });

  it("uses the C vocabulary, and never 'not started'", () => {
    expect(hydrator).toContain('"No record"');
    expect(hydrator).toMatch(/practised/);
    for (const src of [card, catalog]) expect(strip(src)).not.toMatch(/not started|Not started/);
  });

  it("makes one computeMastery() call per pass and reads no other store", () => {
    expect(hydrator.match(/computeMastery\(\)/g)).toHaveLength(1);
    expect(hydrator).not.toMatch(/localStorage|readStore|readAnswers|readConfidence/);
  });

  it("counts only the domain's own topics, from build-time attributes", () => {
    expect(card).toMatch(/data-cg-slugs=\{slugs\}/);
    expect(hydrator).toMatch(/card\.dataset\.cgSlugs/);
    expect(hydrator).toMatch(/mastery\[`\$\{domain\}\/\$\{slug\}`\]/);
  });

  it("never reads the DOM it wrote: every textContent is an assignment, no innerHTML", () => {
    const all = hydrator.match(/\.textContent\b/g) ?? [];
    const writes = hydrator.match(/\.textContent\s*=/g) ?? [];
    expect(all.length).toBeGreaterThan(0);
    expect(writes.length, "a textContent read").toBe(all.length);
    expect(hydrator).not.toMatch(/innerHTML|innerText|getAttribute\(/);
  });

  it("binds its window listeners once, and repaints on page-load, storage and bfcache", () => {
    expect(hydrator).toMatch(/addEventListener\("astro:page-load", hydrateCatalog\)/);
    expect(hydrator).toMatch(/__ipCatalogPage/);
    expect(hydrator).toMatch(/e\.key === ANSWERS_KEY/);
    expect(hydrator).toMatch(/e\.persisted/);
  });

  it("binds no key at all (§15.4: Cmd/Ctrl+K is the palette loader's)", () => {
    for (const src of [catalog, card]) expect(strip(src)).not.toMatch(/keydown|keyup|keypress/);
  });
});

// --- 3. structure: depth, links, figures, targets --------------------------

describe("the page keeps its depth placements, its anchors and its figures", () => {
  it("keeps the §14 placements: .d3-scene grids and the DomainCard tilt", () => {
    expect(catalog).toMatch(/class="cg-grid d3-scene"/);
    expect(catalog).toMatch(/<DomainCard domain=\{d\} n=\{i \+ 1\} tilt \/>/);
    expect(card).toMatch(/tilt && "d3-tilt"/);
  });

  it("declares no 3D transform in either file (the location rule, extended to the card)", () => {
    for (const [name, src] of Object.entries(files)) {
      expect(src, `${name} carries a transform token`).not.toMatch(
        /rotate|perspective\(|translateZ|matrix3d|preserve-3d/,
      );
    }
  });

  it("renders the #track-<key> anchor @lib/atlas links to, for every track", () => {
    expect(catalog).toMatch(/id=\{`track-\$\{t\.key\}`\}/);
    expect(TRACKS.length).toBeGreaterThan(0);
  });

  it("links each group to the section /domain renders for it", () => {
    expect(card).toMatch(/href=\{`\/domain\/\$\{slug\}#group-\$\{g\.key\}`\}/);
    expect(domainPage).toMatch(/anchor: `group-\$\{g\.key\}`/);
  });

  it("keeps the inventory's figures EXACT (no landing-page ballpark rounding)", () => {
    expect(strip(catalog)).not.toMatch(/@lib\/figures|fmtRow|rowCount|ballpark/);
    expect(catalog).toMatch(/totalQuestions\.toLocaleString\("en-US"\)/);
  });

  it("opens the palette from the hero search, with the shared keycap", () => {
    expect(catalog).toMatch(/class="cg-search"\s+data-palette-open/);
    expect(catalog).toMatch(/<span class="kc" data-kc-mod aria-hidden="true">⌘K<\/span>/);
  });

  it("group links are 44px targets except under a fine pointer at >=1024px", () => {
    expect(cardCss).toMatch(/\.catalog-page \.cg-grp \{[^}]*min-height: 44px/);
    expect(cardCss).toMatch(
      /@media \(min-width: 1024px\) and \(pointer: fine\) \{\s*\.catalog-page \.cg-grp \{\s*min-height: 36px;/,
    );
  });
});
