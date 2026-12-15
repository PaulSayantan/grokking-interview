/**
 * /catalog and its parts on Direction C "Command" (CONTRACT.md §15.14): the page,
 * its domain panel (`DomainCard.astro`), its syllabus drawer (`CatalogDrawer.astro`)
 * and its icon sprite (`CatalogIcons.astro`).
 *
 * RE-BASELINED for catalog v2 (spec 2026-12-15-catalog-progress-v2-design.md §1,
 * §3). The page gained a sticky command bar (search, status, view, track pills, in
 * the URL), a zero-orphan bento, a flat view, sample-topic chips, a three-segment
 * meter, Continue links and one shared drawer. Old -> new:
 *  - "every page and panel selector names .catalog-page" -> the same, over the
 *    drawer's and the sprite's style blocks too (`@keyframes` steps are not
 *    selectors and are skipped);
 *  - "every var() resolves" -> the same, with the meter's three widths (`--cg-m`,
 *    `--cg-f`, `--cg-a`) and the drawer;
 *  - "no colour literal" -> the same, over all four files;
 *  - "the panel's text colours are the three AA text tokens" -> the same three
 *    plus `--color-primary-contrast`, which is used only on the flagship's
 *    `--color-primary` Explore fill, and that pair's ratio is checked too;
 *  - "ships the unknown state" / "hides the meter" -> the same, for the
 *    three-segment meter; the Continue link and the Matches row also ship `hidden`;
 *  - "one computeMastery() call per pass and reads no other store" -> one
 *    `computeMastery()` and one `readAnswers()` (the same `ip:answers:v1`: the
 *    Continue link needs the answer times), still no raw `localStorage` and no
 *    other store;
 *  - "counts only the domain's own topics, from build-time attributes" -> from the
 *    build-time catalog JSON (`#cg-data`) through `@lib/insights`' `domainBreakdown`
 *    (a record for a topic the catalog does not list is ignored there);
 *  - "never reads the DOM it wrote" -> the same; the only `textContent` read is
 *    the build-time JSON's;
 *  - "keeps the §14 placements" -> the same placements, new call shape;
 *  - "opens the palette from the hero search" -> the hero search is now the live
 *    filter, a native `type="search"` input; the palette's front door moved to
 *    the empty state ("Search the full text", with the shared keycap);
 *  - "group links are 44px targets" -> the group buttons and every control on the
 *    page (bar, pills, chips, card buttons, drawer rows), 36px or less only under
 *    a fine pointer at >=1024px.
 * Added: the URL-synced filters, the drawer contract, the one JSON data script.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { TRACKS } from "./channels";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const card = read("../components/DomainCard.astro");
const drawer = read("../components/CatalogDrawer.astro");
const icons = read("../components/CatalogIcons.astro");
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
/** `@keyframes` blocks removed: their `from` / `to` steps are not selectors. */
const noKeyframes = (css: string) => css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
/** `{ selector, body }` for every innermost rule (an `@media` wrapper is skipped). */
const rules = (css: string) =>
  [...noKeyframes(css).matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selector: m[1].trim(), body: m[2] }));

const files = {
  "catalog.astro": catalog,
  "DomainCard.astro": card,
  "CatalogDrawer.astro": drawer,
  "CatalogIcons.astro": icons,
} as const;
const cardCss = styles(card);
const pageCss = styles(catalog);
const drawerCss = styles(drawer);
const iconCss = styles(icons);
const allCss = [pageCss, cardCss, drawerCss, iconCss];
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
// (The "no instrument residue" pair moved to `marketing-residue.test.ts`.)

describe("/catalog and its parts: one orange, global tokens only (§15.2)", () => {
  it("every selector in all four style blocks names .catalog-page (no rule can leak)", () => {
    for (const css of allCss) {
      for (const r of rules(css)) {
        for (const part of r.selector.split(",")) {
          expect(part, `unscoped selector: ${part.trim()}`).toContain(".catalog-page");
        }
      }
    }
    expect(rules(pageCss).length + rules(cardCss).length + rules(drawerCss).length).toBeGreaterThan(100);
  });

  it("every var() resolves to a global token, the shell, depth.css or the page's own --cg-*", () => {
    const declared = new Set<string>();
    for (const src of [globalCss, depthCss, baseLayout, ...allCss]) {
      for (const m of src.matchAll(/(--[\w-]+)\s*:/g)) declared.add(m[1]);
    }
    // The meter's three widths are written by the hydrator (and read with a 0% fallback).
    for (const m of hydrator.matchAll(/setProperty\("(--[\w-]+)"/g)) declared.add(m[1]);
    for (const w of ["--cg-m", "--cg-f", "--cg-a"]) expect(declared.has(w), w).toBe(true);
    for (const css of allCss) {
      for (const m of css.matchAll(/var\(\s*(--[\w-]+)/g)) {
        expect(declared.has(m[1]), `${m[1]} is declared nowhere`).toBe(true);
      }
    }
  });

  it("no colour literal in any style block: tokens only, so both themes apply", () => {
    for (const css of allCss) {
      expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(css).not.toMatch(/\b(?:rgba?|hsla?)\(/);
    }
  });

  it("the panel's text colours are the AA text tokens, plus the on-orange label", () => {
    const used = new Set(
      [...cardCss.matchAll(/(?:^|[;{\s])color:\s*var\((--[\w-]+)/g)].map((m) => m[1]),
    );
    expect([...used].sort()).toEqual([
      "--color-primary",
      "--color-primary-contrast",
      "--color-text",
      "--color-text-muted",
    ]);
    // --color-primary-contrast is only ever the label on the flagship's orange fill.
    const onFill = rules(cardCss).filter((r) => /color:\s*var\(--color-primary-contrast\)/.test(r.body));
    expect(onFill.map((r) => r.selector)).toEqual([
      ".catalog-page .cg-open--cta",
      ".catalog-page .cg-card:hover .cg-open--cta",
    ]);
    expect(onFill[0].body).toMatch(/background:\s*var\(--color-primary\)/);
    for (const css of allCss) expect(css).not.toContain("--color-text-faint");
  });

  for (const theme of ["dark", "light"] as const) {
    it(`${theme}: each text token clears 4.5:1 on every ground the panel and drawer paint`, () => {
      for (const ground of ["--color-surface", "--color-surface-2", "--color-bg-2"]) {
        for (const text of ["--color-text", "--color-text-muted", "--color-primary"]) {
          const ratio = contrast(color(theme, text), color(theme, ground));
          expect(ratio, `${text} on ${ground} in ${theme}: ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      }
      const cta = contrast(color(theme, "--color-primary-contrast"), color(theme, "--color-primary"));
      expect(cta, `Explore label in ${theme}: ${cta.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    });
  }
});

// --- 2. the honesty gate and idempotent hydration --------------------------

describe("the page claims nothing it cannot compute (§13.2, §15.5)", () => {
  it("ships the unknown state: an em dash, an empty detail and an empty screen-reader line", () => {
    expect(card).toMatch(/data-cg-mastery data-state="unknown"/);
    expect(card).toMatch(/data-cg-mastered>—</);
    expect(card).toMatch(/data-cg-detail><\/span>/);
    expect(card).toMatch(/data-cg-sr><\/span>/);
    // The hero's coverage: an em dash and an empty sentence until the store is read.
    expect(catalog).toMatch(/<span data-cg-cov>—<\/span>/);
    expect(catalog).toMatch(/data-cg-cov-sr><\/span>/);
  });

  it("hides the meter until the store has a record (an empty bar would read as 0)", () => {
    expect(card).toMatch(/class="cg-meter" aria-hidden="true"/);
    expect(cardCss).toMatch(
      /\[data-state="unknown"\] \.cg-meter,\s*\.catalog-page \.cg-mastery\[data-state="none"\] \.cg-meter \{\s*visibility: hidden;/,
    );
    expect(drawerCss).toMatch(/\.cg-dr__sum\[data-state="none"\] \.cg-dr__meter \{\s*visibility: hidden;/);
  });

  it("ships the Continue link and the Matches row hidden (nothing to continue or match yet)", () => {
    expect(card).toMatch(/data-cg-continue hidden>/);
    expect(card).toMatch(/data-cg-matches hidden>/);
    expect(pageCss).toMatch(/\.catalog-page \[hidden\] \{\s*display: none !important;/);
  });

  it("uses the C vocabulary, and never 'not started' (the status filter says No record)", () => {
    expect(hydrator).toContain('"No record"');
    expect(hydrator).toMatch(/practised/);
    expect(catalog).toMatch(/\["no-record", "No record"\]/);
    for (const src of Object.values(files)) expect(strip(src)).not.toMatch(/not started|Not started/);
  });

  it("reads the one store once per pass: one computeMastery() and one readAnswers()", () => {
    expect(hydrator.match(/computeMastery\(\)/g)).toHaveLength(1);
    expect(hydrator.match(/readAnswers\(\)/g)).toHaveLength(1);
    expect(hydrator).not.toMatch(/localStorage|readStore|readConfidence|readStreak/);
  });

  it("counts only the catalog's own topics, from the build-time JSON", () => {
    expect(catalog).toMatch(/<script is:inline type="application\/json" id="cg-data" set:html=\{dataJson\} \/>/);
    expect(catalog).toMatch(/JSON\.stringify\(data\)\.replace\(\/<\/g, "\\\\u003c"\)/);
    expect(hydrator).toMatch(/domainBreakdown\(e\.domain, mastery\)/);
    expect(hydrator).toMatch(/upNext\(answers, \{ domains: \[e\.domain\] \}, mastery\)/);
  });

  it("never reads the DOM it wrote: the only textContent read is the JSON's, no innerHTML", () => {
    const all = hydrator.match(/\.textContent\b/g) ?? [];
    const writes = hydrator.match(/\.textContent\s*=/g) ?? [];
    const reads = [...hydrator.matchAll(/(\w+)\.textContent\b(?!\s*=)/g)].map((m) => m[1]);
    expect(writes.length).toBeGreaterThan(0);
    expect(reads).toEqual(["dataEl"]);
    expect(all.length).toBe(writes.length + 1);
    expect(hydrator).not.toMatch(/innerHTML|innerText|outerHTML|insertAdjacentHTML|getAttribute\(/);
  });

  it("binds its window listeners once, and repaints on page-load, storage and bfcache", () => {
    expect(hydrator).toMatch(/addEventListener\("astro:page-load", hydrateCatalog\)/);
    expect(hydrator).toMatch(/__ipCatalogPage/);
    expect(hydrator).toMatch(/e\.key === ANSWERS_KEY/);
    expect(hydrator).toMatch(/e\.persisted/);
    // The page's own controls bind once per rendered root.
    expect(hydrator).toMatch(/if \(root\.dataset\.cgBound\) return;/);
  });

  it("binds no key at all (§15.4: Cmd/Ctrl+K is the palette loader's, Esc the dialog's)", () => {
    for (const src of Object.values(files)) expect(strip(src)).not.toMatch(/keydown|keyup|keypress/);
  });
});

// --- 3. the command bar and the URL -----------------------------------------

describe("the command bar: native controls, state in the URL", () => {
  it("is a search landmark with a native search input, capped at MAX_QUERY", () => {
    expect(catalog).toMatch(/<form class="cg-bar" role="search" aria-label="Filter the catalog"/);
    expect(catalog).toMatch(/type="search"\s+name="q"\s+maxlength=\{MAX_QUERY\}/);
  });

  it("status, view and track are radio groups in fieldsets with legends", () => {
    for (const name of ["status", "view", "track"]) {
      expect(catalog, name).toMatch(new RegExp(`type="radio" name="${name}"`));
    }
    expect(catalog.match(/<legend class="sr-only">/g)).toHaveLength(3);
    for (const t of TRACKS) expect(catalog).not.toContain(`value="${t.label}"`); // keys, not labels
    expect(catalog).toMatch(/value=\{t\.key\}/);
  });

  it("reads and writes the URL only through @lib/catalog-filters, without new history entries", () => {
    expect(hydrator).toMatch(/parseFilters\(location\.search, m\.trackKeys\)/);
    expect(hydrator).toMatch(/serializeFilters\(f\)/);
    expect(hydrator).toMatch(/history\.replaceState\(history\.state, ""/);
    expect(hydrator).not.toMatch(/pushState/);
  });

  it("announces the match count politely, and offers Clear filters", () => {
    expect(catalog).toMatch(/<p class="cg-result__t" role="status" data-cg-result>/);
    expect(catalog.match(/data-cg-clear/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("recomputes the bento for what a filter leaves, with the same helper as the build", () => {
    expect(catalog).toMatch(/const spans = bentoLayout\(rest\.length\);/);
    expect(hydrator).toMatch(/const spans = bentoLayout\(rest\.length\);/);
  });
});

// --- 4. the drawer ------------------------------------------------------------

describe("the syllabus drawer: one native modal dialog", () => {
  it("is a <dialog> labelled by its title, opened with showModal and closed natively", () => {
    expect(drawer).toMatch(/<dialog class="cg-drawer" id="cg-drawer" aria-labelledby="cg-dr-t" data-cg-drawer>/);
    expect(hydrator).toMatch(/dlg\.showModal\(\)/);
    expect(hydrator).toMatch(/if \(e\.target === dlg\) dlg\.close\(\)/);
    expect(hydrator).toMatch(/opener\?\.isConnected\) opener\.focus\(\)/);
  });

  it("every opener says it opens a dialog", () => {
    const openers = card.match(/data-cg-open=\{slug\}/g) ?? [];
    expect(openers.length).toBe(2); // the Syllabus button and the group buttons
    expect(card.match(/aria-haspopup="dialog"/g)).toHaveLength(2);
  });

  it("slides only under prefers-reduced-motion: no-preference", () => {
    const outside = drawerCss.replace(/@media \(prefers-reduced-motion: no-preference\)[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    expect(outside).not.toMatch(/animation:/);
    expect(drawerCss).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.catalog-page \.cg-drawer\[open\] \{\s*animation:/);
  });

  it("uses the §13.2 vocabulary for every topic's glyph", () => {
    for (const word of ['"Mastered"', '"Familiar"', '"Attempted"', '"No record"']) expect(hydrator).toContain(word);
    for (const g of ["mastered", "familiar", "attempted", "none"]) expect(icons).toContain(`id="cg-g-${g}"`);
  });
});

// --- 5. structure: depth, links, figures, targets --------------------------

describe("the page keeps its depth placements, its anchors and its figures", () => {
  it("keeps the §14 placements: .d3-scene grids and the DomainCard tilt", () => {
    expect(catalog).toMatch(/class="cg-grid d3-scene"/);
    expect(catalog).toMatch(/<DomainCard domain=\{c\.d\} tilt \/>/);
    expect(card).toMatch(/tilt && "d3-tilt"/);
  });

  it("declares no 3D transform in any of the four files (the location rule, extended)", () => {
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

  it("offers the palette from the empty state, with the shared keycap", () => {
    expect(catalog).toMatch(/data-palette-open aria-haspopup="dialog" aria-keyshortcuts="Meta\+K Control\+K"/);
    expect(catalog).toMatch(/<span class="kc" data-kc-mod aria-hidden="true">⌘K<\/span>/);
  });

  it("uses no CDN and no icon library: every icon is an inline symbol", () => {
    for (const src of Object.values(files)) {
      expect(src).not.toMatch(/https?:\/\/(?!www\.w3\.org)/);
      expect(src).not.toMatch(/lucide|tailwindcss\.com|fonts\.googleapis/);
    }
    expect(icons).toMatch(/id=\{`cgi-\$\{s\}`\}/);
    expect(card).toMatch(/href=\{`#cgi-\$\{slug\}`\}/);
  });

  it("every control is a 44px target except under a fine pointer at >=1024px", () => {
    const at44: [string, string][] = [
      [cardCss, ".catalog-page .cg-grp"],
      [cardCss, ".catalog-page .cg-tchip"],
      [cardCss, ".catalog-page .cg-btn,\n  .catalog-page .cg-continue"],
      [pageCss, ".catalog-page .cg-find__in"],
      [pageCss, ".catalog-page .cg-pill__face"],
      [pageCss, ".catalog-page .cg-seg__face"],
      [drawerCss, ".catalog-page .cg-dr__cta"],
    ];
    for (const [css, sel] of at44) {
      const esc = sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      expect(css, sel).toMatch(new RegExp(`${esc} \\{[^}]*min-height: 44px`));
    }
    expect(drawerCss).toMatch(/\.catalog-page \.cg-dr__act \{[^}]*width: 44px;\s*height: 44px;/);
    expect(drawerCss).toMatch(/\.catalog-page \.cg-dr__x \{[^}]*width: 44px;\s*height: 44px;/);
    // Every smaller size sits inside the fine-pointer desktop query.
    for (const css of [cardCss, pageCss, drawerCss]) {
      const outside = css.replace(/@media \(min-width: 1024px\) and \(pointer: fine\) \{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
      for (const m of outside.matchAll(/min-height: (\d+)px/g)) {
        expect(Number(m[1]), `a ${m[1]}px target outside the fine-pointer query`).toBeGreaterThanOrEqual(44);
      }
    }
  });
});
