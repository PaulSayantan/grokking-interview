/**
 * Guards PA-1: ONE header height, published once, consumed by every element that
 * sticks below it.
 *
 * The failure was arithmetic drift between two files. BaseLayout hid the brand
 * wordmark at `max-width: 399px`; `/catalog` let the shared header WRAP to two rows
 * at `max-width: 400px` and hard-coded the wrapped height (101px) into its sticky
 * track head. Measured on the built site, in Chromium, at every width from 320px up:
 *
 *   320-334px  header 117px (wrapped)   top 101px  -> 16px overlap, 8px of the
 *                                                     track name's ink clipped
 *   335-399px  header  69px             top 101px  -> 32px GAP: a strip of cards
 *                                                     scrolls between the two
 *   400px      header 117px (wrapped —  top 101px  -> 16px overlap, 8px clipped
 *              the wordmark is back at
 *              400 but the wrap rule
 *              still applies)
 *   401-483px  header  73px (the        top  69px  -> 4px tuck
 *              wordmark on two lines)
 *   >=484px    header  69px             top  69px  -> flush
 *
 * The fix removes the causes rather than adding a third number: `/catalog`'s
 * page-scoped header wrap is deleted (BaseLayout's wordmark hide, which landed
 * later, already fixes the overflow it existed for — and fixes it for /progress and
 * the study pages too), the wordmark's leading is capped so two lines still measure
 * 44px, and the height itself is published as `--hdr-h` next to the header.
 *
 * What this file asserts is the SHAPE that keeps it true: one declaration, no
 * literal copies, no page rule reaching into the shared header. The pixel
 * measurements can only be taken in a browser, so they are recorded here.
 *
 * RE-BASELINED for the Command shell (spec §3, plan Task 0.2): the header is now
 * one 56px row at every width, so `--hdr-h` is `3.5rem` (was `4.3125rem`, 69px)
 * and the pages' `var(--hdr-h, …)` fallback is `3.5rem` to match. The shape
 * assertions are unchanged. Measured in Chromium on the dev server at 320, 360,
 * 390, 1024 and 1440px, both themes, on /, /catalog, /progress, /domain, /topic,
 * /study and /practice: the header is 56px and every header item lies inside the
 * client width.
 *
 * RE-BASELINED for Phase 3 (plan Tasks 3.1 and 3.2): both marketing pages left the
 * `.ins` system. The one per-page loop is split, because the two pages no longer
 * stick the same thing:
 *  - `/catalog` (§15.14) still has a sticky track head, now `.catalog-page
 *    .cg-trackhead`, sticky at EVERY width (it was phones only). Measured in
 *    Chromium on the dev server at 320, 390, 1024 and 1440px, both themes: every
 *    stuck head's top is exactly 56px, the header's bottom edge.
 *  - `/` (§15.13) has no sticky track head any more. What is asserted for it is
 *    what still exists: no literal header-height copy, and ANY sticky rule it gains
 *    must read `var(--hdr-h…)`.
 *
 * RE-BASELINED for catalog v2 (CONTRACT.md §15.14): `/catalog`'s sticky element
 * is now the command bar, `.catalog-page .cg-bar` (search, status, view, track
 * pills), and its track heads are no longer sticky: two stacked sticky elements
 * would need a second offset copied from the bar's height. The two catalog
 * checks below follow it, old -> new: "the sticky track head reads var(--hdr-h)"
 * -> "the sticky command bar reads var(--hdr-h)"; "the track head is sticky at
 * every width" -> "the command bar is sticky at every width". The track sections'
 * `scroll-margin-top` is `calc(var(--hdr-h, 3.5rem) + var(--cg-bar-h))`, which
 * the literal-copy check below still covers. Measured in Chromium on the dev
 * server at 320, 390, 1024 and 1440px, both themes: the stuck bar's top is
 * exactly 56px, the header's bottom edge.
 *
 * The literal-copy regex now matches the `top` property itself (and the
 * `scroll-margin-top` / `scroll-padding-top` offsets), not `padding-top`: the new
 * landing hero has an unrelated `padding-top: 3.5rem`, which `\btop:` matched.
 * The "no page changes the header's height" check is now a rule scan: no page rule
 * whose selector names the shared header (`body > header`, `.app-hdr`) may set a
 * property that changes its height, replacing a regex keyed on `html:has(.ins…)`.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const baseLayout = read("../layouts/BaseLayout.astro");
const catalog = read("../pages/catalog.astro");
const index = read("../pages/index.astro");

/** Comment-stripped, because these comments quote the very values asserted absent. */
const strip = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "");
/** Every `<style …>` block's body, comments stripped. */
const styles = (src: string) =>
  [...strip(src).matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
/** `{ selector, body }` for every innermost rule (an `@media` wrapper is skipped). */
const rules = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({
    selector: m[1].trim(),
    body: m[2],
  }));

const pages = { catalog: styles(catalog), index: styles(index) } as const;

describe("the header's height is declared once, in BaseLayout", () => {
  it("publishes --hdr-h once, plus the reader's compact-density override beside it", () => {
    // RE-BASELINED for the reader settings (plan Task A3, spec §5 "Compact"): the
    // header is 56px, or 50px under `html[data-density="compact"]`. Both values
    // live in BaseLayout, one rule apart, and every consumer still reads the
    // property, so the drift this file guards (a hand-kept copy) stays impossible.
    // Was: `toEqual(["3.5rem"])`.
    const decls = [...baseLayout.matchAll(/--hdr-h:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(decls, "--hdr-h: the base value, then the compact override").toEqual(["3.5rem", "3.125rem"]);
    const css = strip(baseLayout);
    expect(css).toMatch(/:root \{ --hdr-h: 3\.5rem; \}\s*\[data-density="compact"\] \{ --hdr-h: 3\.125rem; \}/);
  });

  it("caps the brand row so a wrapped wordmark cannot make the header taller", () => {
    // 22px leading x 2 lines = the 44px min-height brand row. At Tailwind's
    // text-base leading (24px) two lines were 48px and the header measured 73px.
    expect(strip(baseLayout)).toMatch(
      /body > header \.brand-wordmark \{[^}]*line-height:\s*1\.375/,
    );
  });

  it("keeps the wordmark's own breakpoint, now the only one the header has", () => {
    expect(
      [...baseLayout.matchAll(/@media \(max-width: 399px\)/g)].length,
      "the wordmark breakpoint must be declared once",
    ).toBe(1);
    // 400 was the OTHER half of the disagreement: /catalog wrapped the header one
    // pixel wider than BaseLayout hid the wordmark, which is the band that clipped.
    expect(baseLayout).not.toContain("max-width: 400px");
  });
});

describe("the pages that stick below it consume the property, not the number", () => {
  it("catalog: the sticky command bar reads var(--hdr-h)", () => {
    const bar = rules(pages.catalog).find((r) => r.selector === ".catalog-page .cg-bar");
    expect(bar, "no `.catalog-page .cg-bar` rule").toBeDefined();
    expect(bar!.body).toMatch(/position:\s*sticky;/);
    expect(bar!.body).toMatch(/top:\s*var\(--hdr-h, 3\.5rem\);/);
  });

  it("catalog: the command bar is sticky at every width, and it is the page's only sticky rule", () => {
    // The base rule (outside any @media) carries it, so no width loses it.
    const base = pages.catalog.replace(/@media[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
    expect(base).toMatch(/\.catalog-page \.cg-bar \{[^}]*position:\s*sticky/);
    const sticky = rules(pages.catalog).filter((r) => /position:\s*sticky/.test(r.body));
    expect(sticky.map((r) => r.selector)).toEqual([".catalog-page .cg-bar"]);
  });

  for (const [name, css] of Object.entries(pages)) {
    it(`${name}: every sticky rule sticks at var(--hdr-h), never at a number`, () => {
      for (const r of rules(css).filter((x) => /position:\s*sticky/.test(x.body))) {
        expect(r.body, `${r.selector} sticks without --hdr-h`).toMatch(
          /(?:^|[;\s])top:\s*(?:var\(--hdr-h[,)]|calc\([^;]*var\(--hdr-h)/,
        );
      }
    });

    it(`${name}: keeps no literal copy of the header height`, () => {
      // 6.3125rem was the hand-maintained 101px wrapped-header copy and 4.3125rem
      // the old 69px one-row height: neither may come back. The current one-row
      // height (3.5rem = 56px) may be an offset ONLY as the var() fallback; a bare
      // `top: 3.5rem` / `top: 56px` (or a scroll margin of it) is a second copy.
      // `padding-top` / `margin-top` are not offsets under the header and are not
      // matched: the landing hero's `padding-top: 3.5rem` is unrelated.
      expect(css).not.toContain("6.3125rem");
      expect(css).not.toContain("4.3125rem");
      expect(css, "a literal copy of the header height").not.toMatch(
        /(?:^|[^\w-])(?:scroll-margin-|scroll-padding-)?top:\s*(?:3\.5rem|56px)\b/m,
      );
    });
  }

  /**
   * The shared header is BaseLayout's. A page may not restyle it in any way that
   * changes its height, because every sticky offset on every page assumes the one
   * `--hdr-h` row. (Phase 3 also deleted /catalog's L12 rule, `html:has(.ins-catalog)
   * body > header > div { max-width: 1392px }`: on the Command shell the header's
   * only `div` child is the 2px progress line, so it had been widening that.)
   */
  it("no marketing page can change the shared header's HEIGHT", () => {
    for (const [name, css] of Object.entries(pages)) {
      for (const r of rules(css).filter((x) => /body\s*>\s*header|\.app-hdr\b/.test(x.selector))) {
        expect(r.body, `${name} restyles the shared header: ${r.selector}`).not.toMatch(
          /(?:^|[;\s])(?:height|min-height|max-height|padding(?:-top|-bottom|-block)?|flex-wrap|row-gap|line-height|font-size)\s*:/,
        );
      }
      expect(css, `${name} still wraps the shared header`).not.toContain(
        "flex-wrap: wrap; row-gap",
      );
    }
  });
});
