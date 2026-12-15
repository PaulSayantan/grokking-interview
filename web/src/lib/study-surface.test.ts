/**
 * Guards the /study READ surface — since Phase 1 (Task 1.3) the Direction C
 * "Command" read (CONTRACT.md §15.10) — against the failures that leave the page
 * building, rendering and looking almost right.
 *
 * NOTHING HERE TOUCHES `study-css.test.ts` OR `theme-css.test.ts`. Those are the
 * frozen reading contract; this file only ADDS, and several checks below exist to
 * prove this surface did not disturb them.
 *
 * RE-BASELINED for Task 1.3. The atlas read (§13.5) is gone: the locator, the route
 * line, the right-pinned spine (`StudyRoute.astro`, the `toc-*` hooks, its observer)
 * and the `Section NN` folio counters. Its MARKUP pins are replaced by pins on the C
 * markup (RoutePanel, OutlineRail, study-shell.ts). Every invariant that still
 * applies is re-asserted, in the same seven groups:
 *
 *  1. THE READING CONTRACT. The measure is global.css's measured 66ch; the desktop
 *     leading and block gap follow the reader (1.68 / 1.35em at the :root
 *     fallbacks, x the pack, Line spacing and compact); the right-only bleed stays, capped
 *     by the article column (it used to be capped by the pinned TOC).
 *  2. HONESTY (spec §5). The five status words and no others; nothing claimed
 *     before a store is read; the count column behind /topic's gate; and no import
 *     of the retrieval module, anywhere on this surface.
 *  3. ZERO CLS ON THE PROMPT ROW. The page no longer restyles the row at all, so
 *     global.css (and `study-css.test.ts`) is its only owner.
 *  4. GRAFT 2's HAZARD. The frozen two-selector bleed list, and plates and
 *     diagrams each keeping their own bleed rule.
 *  5. THE WITHDRAWN ACCELERATORS stay withdrawn, and the new shell binds no key.
 *  6. NO-JS, THE SHELL CONTRACT, AND THE RETIRED DEVICES.
 *  7. THE COMMAND LAYOUT: the grid tokens, the sheets, zen, the shared contracts.
 *
 * EVERY assertion runs against COMMENT-STRIPPED source, because these files' own
 * comments name the very strings they prove are absent.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
}

function raw(rel: string): string {
  return readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");
}
function source(rel: string): string {
  return stripComments(raw(rel));
}

const pageSrc = source("../pages/study/[domain]/[slug].astro");
const routeSrc = source("../components/RoutePanel.astro");
const outlineSrc = source("../components/OutlineRail.astro");
const shellSrc = source("../scripts/study-shell.ts");
const plateSrc = source("../../plugins/rehype-plates.mjs");
const quickCheckSrc = raw("../components/QuickCheck.tsx");
const depthCss = raw("../styles/depth.css");
const globalCss = raw("../styles/global.css");

/** A component's or page's `<style is:global>` body (the last one in the file). */
function styleOf(src: string, name: string): string {
  const open = src.lastIndexOf("<style is:global>");
  expect(open, `${name} must carry a <style is:global> block`).toBeGreaterThan(-1);
  const close = src.lastIndexOf("</style>");
  expect(close).toBeGreaterThan(open);
  return src.slice(open + "<style is:global>".length, close);
}
const pageCss = styleOf(pageSrc, "the /study page");
const routeCss = styleOf(routeSrc, "RoutePanel");
const outlineCss = styleOf(outlineSrc, "OutlineRail");
const surfaceCss = [pageCss, routeCss, outlineCss].join("\n");

interface Rule {
  selector: string;
  body: string;
}
function rules(src: string): Rule[] {
  const out: Rule[] = [];
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue; // an @media/@supports opener
    if (/^(from|to|\d+%)$/.test(selector)) continue; // a keyframe stop
    out.push({ selector, body: m[2] });
  }
  return out;
}
function ruleFor(src: string, selector: string): Rule | undefined {
  return rules(src).find((r) => r.selector === selector);
}

/** The markup half of an .astro file: frontmatter, style blocks and scripts removed. */
function markupOf(src: string): string {
  let m = src.slice(src.indexOf("---", 3) + 3);
  m = m.slice(0, m.lastIndexOf("<style is:global>"));
  // The SELF-CLOSING script goes first: `<script … />` has no closing tag, so a
  // single `<script[\s\S]*?<\/script>` pass would swallow everything down to the
  // first real `</script>` and every markup assertion would pass vacuously.
  return m.replace(/<script[^>]*\/>/g, "").replace(/<script[\s\S]*?<\/script>/g, "");
}
const pageMarkup = markupOf(pageSrc);
const routeMarkup = markupOf(routeSrc);
const outlineMarkup = markupOf(outlineSrc);

/** Every `<script>` body on the page. */
const pageScripts = (pageSrc.match(/<script[\s\S]*?<\/script>/g) ?? []).join("\n");

// --- 1. the reading contract ----------------------------------------------

describe("the reading contract survives the Command rebuild", () => {
  it("declares no measure of its own: global.css's measured 66ch is the one value", () => {
    // Phase 1, Task 1.2: global.css's `--measure` was MEASURED (66ch = 749px at
    // 1440px, a 77-character median line on the scalability topic, CONTRACT §8).
    // Task 1.3 re-measured it on this layout: unchanged. The doc is one measure
    // wide in the prose font, so it never narrows the measure either.
    for (const css of [pageCss, routeCss, outlineCss]) {
      expect([...css.matchAll(/--measure:\s*([^;]+)/g)]).toEqual([]);
      expect(css).not.toMatch(/--measure-wide\s*:/);
      expect(css).not.toMatch(/(^|[;{\s])--prose-body\s*:/);
    }
    // Re-baselined (reader settings plan, Task A2): global.css's measure is now
    // `--reader-cpl` characters of the pack's body face (was the measured 66ch).
    expect(globalCss).toMatch(
      /--measure:\s*calc\(var\(--reader-cpl\) \* var\(--pack-cw\) \* var\(--prose-body\)\)/,
    );
    expect(globalCss).toMatch(/--measure-wide:\s*80ch/);
    const doc = ruleFor(pageCss, ".study-page .sp-doc");
    expect(doc, "the article column rule is gone").toBeTruthy();
    expect(doc!.body).toMatch(/max-width:\s*calc\(var\(--measure\) \+ 3rem\)/);
    // `ch` in the doc resolves against the prose body, like `.prose`'s own.
    expect(doc!.body).toMatch(/font-size:\s*var\(--prose-body/);
  });

  it("keeps the desktop leading and block gap at the reader's 1.68 / 1.35em", () => {
    // Re-baselined selector (Task 1.3): `.atl.study-page …` -> `.study-page …`.
    // The gap is `:where()`-wrapped so an H2 keeps global.css's 2.75em opening
    // (the atlas rule's (0,3,0) weight pulled every H2 down to 1.35em).
    //
    // Re-baselined values (reader settings plan, Phase 1 follow-ups): the fixed
    // 1.68 / 1.35em overrode the pack's leading, the Line spacing offset and
    // compact density. The leading keeps its -0.02 relationship to the prose's
    // own `calc(var(--pack-lh) + var(--lh-offset))` (1.7 -> 1.68 at the :root
    // fallbacks), and the gap scales by `--gap-k` like every global.css gap.
    const leading = ruleFor(pageCss, ".study-page .study-prose");
    expect(leading, "the desktop leading rule is gone").toBeTruthy();
    expect(leading!.body).toMatch(
      /line-height:\s*calc\(var\(--pack-lh\) \+ var\(--lh-offset\) - 0\.02\)/,
    );
    const gap = ruleFor(pageCss, ":where(.study-page) .study-prose > * + *");
    expect(gap, "the desktop block-gap rule is gone").toBeTruthy();
    expect(gap!.body).toMatch(/margin-top:\s*calc\(1\.35em \* var\(--gap-k\)\)/);
  });

  it("caps the right-only bleed at the article column, not at a pinned TOC", () => {
    // Re-baselined (Task 1.3). Was `max-width: calc(100% + var(--prose-bleed))`
    // beside a TOC pinned flush right by `margin-right: calc(1rem - (100vw -
    // 100%) / 2)`. The outline now closes the column, so the cap is whichever
    // comes first: the 4rem bleed, or 1rem short of the column edge.
    const CAP = /max-width:\s*min\(calc\(100% \+ var\(--prose-bleed\)\), calc\(50% \+ 50cqi - 1rem\)\)/;
    const bare = ruleFor(pageCss, ".study-page .study-prose > pre, .study-page .study-prose > table");
    expect(bare, "the bleed cap for bare pre/table is gone").toBeTruthy();
    expect(bare!.body).toMatch(CAP);
    const main = ruleFor(pageCss, ".study-page .sp-main");
    expect(main!.body, "cqi needs the column as its container").toMatch(/container-type:\s*inline-size/);
    expect(pageCss).not.toMatch(/margin-right:\s*calc\(1rem - \(100vw - 100%\) \/ 2\)/);
  });

  it("declares nothing on :root and no colour hex outside a var() fallback", () => {
    expect(surfaceCss).not.toMatch(/:root/);
    expect(surfaceCss.replace(/var\([^)]*\)/g, "")).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
  });

  it("names .study-page in every selector, so no rule can leak to another page", () => {
    // Re-baselined (Task 1.3): was "contains `.atl`" (§12 rule 1). The page left
    // the atlas namespace; `.study-page` is its scope, and the moved panels live
    // inside it even while they sit in a sheet.
    for (const r of rules(surfaceCss)) {
      expect(r.selector, `${r.selector} is not scoped to the study page`).toContain(".study-page");
    }
  });

  it("keeps this surface out of global.css", () => {
    for (const own of ["sp-route", "sp-outline", "sp-dock", "sp-sheet", "rt-link", "ol-nav", "atl-plate"]) {
      expect(globalCss, `${own} must not be in global.css`).not.toContain(own);
    }
  });

  it("lets global.css clear the header on an anchor jump (no second bar to clear)", () => {
    // Re-baselined (Task 1.3). Was `scroll-margin-top: calc(5.5rem +
    // var(--atl-locator-h))` for the 46px locator. With the locator gone, the
    // headings' `calc(var(--hdr-h, 3.5rem) + 1.5rem)` in global.css is the one rule.
    expect(pageCss).not.toMatch(/atl-locator-h/);
    for (const r of rules(pageCss)) {
      if (!/scroll-margin-top/.test(r.body)) continue;
      expect(r.selector, "only the article landmark sets its own clearance").toBe(".study-page .sp-article");
    }
    expect(globalCss).toMatch(/scroll-margin-top:\s*calc\(var\(--hdr-h, 3\.5rem\) \+ 1\.5rem\)/);
  });
});

// --- 2. honesty ------------------------------------------------------------

describe("the page claims only what the stores can justify", () => {
  const surface = [pageSrc, routeSrc, outlineSrc, shellSrc].join("\n").toLowerCase();

  it("never uses a word the stores cannot justify", () => {
    for (const word of ["not visited", "mastered", "sections read", "legs read", "unread"]) {
      expect(surface, `"${word}" is a claim this surface cannot compute`).not.toContain(word);
    }
  });

  it("says exactly the five status words of spec §5, and nothing else", () => {
    const labels = shellSrc.match(/const STATUS_LABEL[^}]*\}/)?.[0] ?? "";
    expect(labels, "the shell's status vocabulary is gone").toBeTruthy();
    const words = [...labels.matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]);
    expect(words).toEqual(["Interview ready", "Shaky", "Needs review", "Read", "Not marked"]);
    for (const w of words) expect(routeSrc, `the legend is missing "${w}"`).toContain(`"${w}"`);
    // `Read` comes from ip:read:v1 only; the rest from ip:confidence:v1.
    expect(shellSrc).toMatch(/readConfidence\(/);
    expect(shellSrc).toMatch(/sectionsFor\(readStore\(READ_KEY\)/);
  });

  it("claims nothing before a store is read: an empty status, an em dash for readiness", () => {
    expect(routeMarkup).toMatch(/data-status="unknown"/);
    expect(routeMarkup).toMatch(/<span data-sp-status><\/span>/);
    expect(routeMarkup).toMatch(/data-sp-ready-n>—</);
    expect(pageMarkup).toMatch(/data-sp-ready-n>—</);
  });

  it("prints the per-section count only behind /topic's gate", () => {
    // `counted > 0` is per TOPIC; a stale anchor leaves one section on a false "0".
    expect(pageSrc).toMatch(/const showCounts = manifest\.exact && manifest\.counted === questionCount/);
    expect(routeMarkup).toMatch(/\{showCounts && \(\s*<span class="rt-q"/);
  });

  it("never imports the retrieval module, anywhere on this surface", () => {
    for (const [name, src] of Object.entries({ pageSrc, routeSrc, outlineSrc, shellSrc })) {
      expect(src, `${name} imports @lib/progress`).not.toMatch(/from ["']@lib\/progress["']/);
      expect(src, `${name} reads the answer store`).not.toMatch(/ip:answers/);
    }
  });

  it("ships the live section chip's server state as the first section", () => {
    expect(pageMarkup).toMatch(/data-sp-chip-sec>Section 01</);
  });
});

// --- 3. zero CLS on the prompt row ---------------------------------------

describe("the prompt row belongs to global.css alone", () => {
  it("the page block declares no prompt-row rule at all", () => {
    // Re-baselined (Task 1.3). The atlas page restyled `.pd-line` and `.pd-row`
    // here (and had to prove its state variants carried no box property). Those
    // rules are gone, so the reveal block in global.css — whose height parity
    // `study-css.test.ts` freezes — is the row's only owner.
    for (const r of rules(surfaceCss)) {
      expect(r.selector, `${r.selector} restyles the prompt row`).not.toMatch(/pd-line|pd-row|data-pd-state/);
    }
    expect(globalCss).toMatch(/min-height:\s*44px/);
  });

  it("hides nothing a no-JS reader must still get", () => {
    for (const r of rules(surfaceCss)) {
      if (!/display:\s*none/.test(r.body)) continue;
      expect(r.selector, `${r.selector} hides prompt content`).not.toMatch(/pd-body|pd-panel__item|pd-line--/);
    }
  });
});

// --- 4. GRAFT 2: the plate hazard ---------------------------------------

describe("GRAFT 2 — plates keep the bleed and never touch a diagram", () => {
  it("leaves the frozen two-selector list in global.css exactly as it was", () => {
    expect(globalCss).toMatch(/\.prose > pre,\s*\n?\s*\.prose > table \{/);
    expect(globalCss).not.toMatch(/\.prose > figure/);
  });

  it("wraps only ROOT-LEVEL blocks, and never a mermaid pre", () => {
    expect(plateSrc).not.toMatch(/visit\(/);
    expect(plateSrc).toMatch(/tree\.children/);
    expect(plateSrc).toMatch(/isMermaid/);
  });

  it("numbers plates per document and captions them", () => {
    expect(plateSrc).toMatch(/atl-plate__no/);
    expect(plateSrc).toMatch(/Plate \$\{pad\(n\)\}/);
    expect(plateSrc).toMatch(/data-pagefind-ignore/);
  });

  it("gives the plate its OWN bleed rule, not a third selector on the frozen list", () => {
    // Re-baselined (Task 1.3): this rule lived in AtlasFoundation.astro, which the
    // study page no longer includes. It is restated here with the column cap.
    const plate = ruleFor(pageCss, ".study-page .study-prose > figure.atl-plate");
    const bleed = rules(pageCss).find(
      (r) => r.selector === ".study-page .study-prose > figure.atl-plate" && /width:\s*max\(var\(--measure-wide\)/.test(r.body),
    );
    expect(plate && bleed, "a plated pre must still bleed right at >=1024px").toBeTruthy();
    expect(bleed!.body).toMatch(/max-width:\s*min\(calc\(100% \+ var\(--prose-bleed\)\)/);
    expect(ruleFor(pageCss, ".study-page .study-prose > figure.atl-plate > pre, .study-page .study-prose > figure.atl-plate > table")!.body).toMatch(/max-width:\s*none/);
  });

  it("counts a plate as one reading block, so coverage keeps its meaning", () => {
    expect(source("./reading.ts")).toMatch(/BLOCK_SELECTOR = "[^"]*\bfigure\b/);
  });

  it("keeps the mermaid width rule matching a BARE pre, capped like the rest", () => {
    expect(pageCss).toMatch(/pre\.mermaid\s*\{[^}]*max\(var\(--measure-wide\)/);
    const m = ruleFor(pageCss, ".study-page .study-prose > pre.mermaid");
    expect(m!.body).toMatch(/max-width:\s*min\(/);
    expect(m!.body).not.toMatch(/max-width:\s*none/);
  });

  it("keeps every §14 depth placement on the plates, callouts and the onward card", () => {
    // Re-baselined (Task 1.3): depth.css's `.atl.study-page …` hooks follow the
    // page out of `.atl` (`.study-page …`), and `.st-onward` became `.sp-onward`.
    for (const sel of [".study-page .prose > figure.atl-plate", ".study-page .prose blockquote.callout", ".study-page .sp-onward"]) {
      expect(depthCss, `${sel} lost its depth recipe`).toContain(sel);
    }
    expect(depthCss).not.toMatch(/\.atl\.study-page/);
    expect(pageMarkup).toMatch(/class="sp-onward"/);
  });
});

// --- 5. the WITHDRAWN accelerators stay withdrawn -----------------------

describe("no single-character accelerator, and no key binding on this surface", () => {
  it("keeps both routes as ordinary anchors", () => {
    expect(pageMarkup).toMatch(/<a href=\{practiceHref\} class="sp-cta" id="st-route-practice">/);
    expect(pageMarkup).toContain("st-route-next");
  });

  it("declares no ROUTES map and binds no keydown, in the page or the shell", () => {
    for (const [name, src] of Object.entries({ pageScripts, shellSrc })) {
      expect(src, name).not.toMatch(/\bROUTES\b/);
      expect(src, name).not.toMatch(/\bonRouteKey\b|\bannounceRouteKeys\b|\binEditable\b/);
      expect(src, name).not.toMatch(/__atl\w*Keys/);
      expect(src, name).not.toMatch(/addEventListener\(\s*["']key(down|up|press)["']/);
    }
    // The reveal client lists "keydown" among its passive ACTIVITY events (the idle
    // veto); it reads no key. The shell names no key event and reads no key at all.
    expect(shellSrc).not.toMatch(/["']key(down|up|press)["']/);
    // (`e.key` appears once, on the `storage` event: a localStorage key, not a key press.)
    expect(shellSrc).not.toMatch(/KeyboardEvent|\.keyCode\b|\.code\b|\.which\b/);
    expect(shellSrc.match(/\.key\b/g) ?? []).toHaveLength(
      (shellSrc.match(/e\.key === (CONFIDENCE_KEY|SAVED_KEY|READ_KEY|NOTES_KEY|null)/g) ?? []).length,
    );
  });

  it("prints no <kbd> and claims no aria-keyshortcuts; the ⌘K keycap is a span", () => {
    for (const [name, src] of Object.entries({ pageMarkup, routeMarkup, outlineMarkup, pageScripts, shellSrc })) {
      expect(src, name).not.toMatch(/<kbd\b/);
      expect(src, name).not.toContain("aria-keyshortcuts");
      expect(src, name).not.toMatch(/atl-kbd/);
    }
    expect(pageMarkup).toMatch(/<button type="button" class="sp-jump" data-palette-open aria-haspopup="dialog">/);
    expect(pageMarkup).toMatch(/<span class="kc" data-kc-mod aria-hidden="true">⌘K<\/span>/);
  });

  it("gives exactly one anchor the onward id, whichever branch renders", () => {
    const ids = pageMarkup.match(/id=\{?"?st-route-next"?\}?/g) ?? [];
    expect(ids.length, "the onward route is declared in three branches").toBe(2);
    expect(pageMarkup).toMatch(/seamOnward \? undefined : "st-route-next"/);
  });
});

// --- 6. no-JS, the shell contract, the retired devices ---------------------

describe("no-JS works, the shell is idempotent, and the atlas devices stay retired", () => {
  it("server-renders every route row and every outline list", () => {
    expect(routeMarkup).toMatch(/sections\.map\(\(s\) => \(\s*<li\s+class="rt-item"/);
    expect(routeMarkup).toMatch(/<a class="rt-link" href=\{`#\$\{s\.id\}`\}/);
    expect(outlineMarkup).toMatch(/<ol class="ol-list" data-sp-ol=\{s\.id\}/);
    // Below 1024px with scripting off the sheet cannot open: the route renders inline.
    expect(routeCss).toMatch(/@media \(scripting: none\) and \(max-width: 1023px\)/);
    expect(pageCss).toMatch(/@media \(scripting: none\)\s*\{\s*\.study-page \.sp-dock/);
  });

  it("the shell never builds markup: one download anchor is the only element it creates", () => {
    expect(shellSrc).not.toMatch(/innerHTML|insertAdjacentHTML|outerHTML|cloneNode/);
    expect(shellSrc.match(/createElement\(/g) ?? []).toHaveLength(1);
    expect(shellSrc).toMatch(/createElement\("a"\)/);
  });

  it("binds once per window and rebuilds page state on every astro:page-load", () => {
    expect(shellSrc).toMatch(/if \(!w\.__ipStudyShell\) \{\s*w\.__ipStudyShell = true;/);
    expect(shellSrc).toMatch(/document\.addEventListener\("astro:page-load", init\)/);
    expect(shellSrc).toMatch(/document\.addEventListener\("astro:before-swap", teardown\)/);
    expect(shellSrc).toMatch(/if \(state\?\.page === page\) return;/);
  });

  it("drives --hdr-progress on <html> and resets it on astro:before-swap", () => {
    expect(shellSrc).toMatch(/document\.documentElement\.style\.setProperty\("--hdr-progress"/);
    expect(shellSrc).toMatch(/document\.documentElement\.style\.removeProperty\("--hdr-progress"\)/);
  });

  it("re-renders the route on ip:confidence and ip:read, and saves through the stores", () => {
    expect(shellSrc).toMatch(/addEventListener\("ip:confidence", paintStatus\)/);
    expect(shellSrc).toMatch(/addEventListener\("ip:read", paintStatus\)/);
    expect(pageScripts).toMatch(/new CustomEvent\("ip:read"/);
    expect(shellSrc).toMatch(/toggleSaved\(s\.topicKey/);
    expect(shellSrc).toMatch(/writeNote\(s\.topicKey/);
    expect(shellSrc).toMatch(/`\$\{s\.slug\}-notes\.md`/);
  });

  it("the drill card never promises more questions than a quick check serves", () => {
    const island = quickCheckSrc.match(/export const QC_MAX = (\d+);/)?.[1];
    const mine = shellSrc.match(/const QC_SERVED_MAX = (\d+);/)?.[1];
    expect(island).toBeTruthy();
    expect(mine, "the shell's copy of QC_MAX drifted").toBe(island);
    // It reads the build-time tally, never the button's label.
    expect(shellSrc).toMatch(/qc\.dataset\.qcCount/);
  });

  it("keeps only the reveal client's two observers in the page", () => {
    // Re-baselined (Task 1.3): was 3 (the atlas position observer + the reveal
    // client's two). The scroll-spy is study-shell.ts's, and it reads heading
    // rects on a rAF-throttled scroll, so it needs no observer.
    expect((pageScripts.match(/new IntersectionObserver/g) ?? []).length).toBe(2);
    expect(pageScripts).toContain("blockIO");
    expect(pageScripts).toContain("deptIO");
    // The reveal client's last-section fallback names the outro that exists.
    expect(pageScripts).toMatch(/page\.querySelector\("\.sp-outro"\)/);
    expect(pageMarkup).toMatch(/<div class="sp-outro">/);
  });

  it("retires every atlas device, and the devices atlas itself retired", () => {
    for (const gone of [
      "AtlasFoundation",
      "StudyRoute",
      "atl-locator",
      "st-loc",
      "toc-aside",
      "data-toc-link",
      "atl-meter",
      "atl-route",
      "atl-sec",
      "--st-",
      "--atl-ch",
      "--topic-accent",
      "atlasChannel",
      "scroll-progress",
      "study-crumbs",
      "study-hero",
      "text-gradient",
      "DomainSidebar",
      "reveal-fade-up",
    ]) {
      expect(pageSrc, `${gone} came back`).not.toContain(gone);
    }
    // The folio counters must go so global.css's badges render (CONTRACT §15.8).
    expect(surfaceCss).not.toMatch(/counter-(reset|increment):\s*atl-sec/);
    expect(surfaceCss).not.toMatch(/h2::before/);
    expect(pageMarkup).not.toMatch(/class="[^"]*\batl\b/);
  });

  it("animates only behind prefers-reduced-motion, and no scroll-driven timeline", () => {
    expect(surfaceCss).not.toMatch(/animation-timeline/);
    const anim = surfaceCss.search(/^\s*animation:/m);
    expect(anim).toBeGreaterThan(0);
    expect(surfaceCss.slice(0, anim).lastIndexOf("prefers-reduced-motion: no-preference")).toBeGreaterThan(0);
  });

  it("renders no second <main> — BaseLayout owns the landmark", () => {
    expect(pageMarkup).not.toContain("<main");
  });
});

// --- 7. the Command layout -------------------------------------------------

describe("the Command layout and the shared Phase 1 contracts", () => {
  it("uses BaseLayout's app layout with crumbs, the topic and the header switch", () => {
    expect(pageMarkup).toMatch(/layout="app"/);
    expect(pageMarkup).toMatch(/crumbs=\{\[/);
    expect(pageMarkup).toMatch(/topic=\{\{ domain: domain!, slug: slug!, title \}\}/);
    expect(pageMarkup).toMatch(/<SurfaceSwitch\s+slot="header-actions"\s+variant="header"\s+current="study"/);
    expect(pageMarkup).toMatch(/<SurfaceSwitch variant="page" current="study"/);
  });

  it("puts every script hook on the OUTERMOST wrapper, not on <main>", () => {
    const wrapper = pageMarkup.match(/<div\s+class="study-page"[^>]*>/)?.[0] ?? "";
    for (const attr of ["data-pd-topic", "data-topic", "data-pool", "data-explanations"]) {
      expect(wrapper, `${attr} left the wrapper`).toContain(attr);
    }
    expect(wrapper).toContain("/questions/${domain}/${slug}.slim.json");
    expect(pageSrc).not.toMatch(/main\[data-pool\]/);
  });

  it("lays out rail | route | article | outline from the shell's tokens", () => {
    expect(pageCss).toMatch(/grid-template-columns:\s*var\(--route-w\) minmax\(0, 1fr\);/);
    expect(pageCss).toMatch(/grid-template-columns:\s*var\(--route-w\) minmax\(0, 1fr\) var\(--outline-w\);/);
    expect(pageCss).toMatch(/@media \(min-width: 1280px\)/);
    for (const css of [routeCss, outlineCss]) {
      expect(css).toMatch(/position:\s*sticky;\s*top:\s*var\(--hdr-h\);/);
      expect(css).toMatch(/height:\s*calc\(100dvh - var\(--hdr-h\)\)/);
    }
  });

  it("marks both panels and the dock data-zen-hide, and zen collapses the grid", () => {
    expect(routeMarkup).toMatch(/<aside class="sp-route"[^>]*data-zen-hide/);
    expect(outlineMarkup).toMatch(/<aside class="sp-outline"[^>]*data-zen-hide/);
    expect(pageMarkup).toMatch(/<div class="sp-dock"[^>]*data-zen-hide/);
    expect(pageCss).toMatch(/html\[data-zen="on"\] \.study-page \.sp-grid/);
  });

  it("opens the panels below their breakpoints as native modal dialogs", () => {
    expect((pageMarkup.match(/<dialog class="sp-sheet/g) ?? []).length).toBe(2);
    expect(shellSrc).toMatch(/dlg\.showModal\(\)/);
    // One copy of each row: the inner node is moved, never cloned.
    expect(shellSrc).toMatch(/dlg\.append\(inner\)/);
    expect(shellSrc).toMatch(/home\.append\(inner\)/);
  });

  it("gives every attribute-hidden element a [hidden] companion rule", () => {
    // §13.3 failure mode 1: `.study-page .x { display: … }` (0,2,0) beats the
    // global `[hidden]` reset, so a hidden row would stay on screen.
    for (const sel of [".study-page .rt-item[hidden]", ".study-page .rt-empty[hidden]"]) {
      expect(rules(routeCss).some((r) => r.selector.split(", ").includes(sel)), sel).toBe(true);
    }
    for (const sel of [".study-page .ol-pane[hidden]", ".study-page .ol-list[hidden]", ".study-page .ol-drill[hidden]"]) {
      expect(rules(outlineCss).some((r) => r.selector.split(", ").includes(sel)), sel).toBe(true);
    }
  });

  it("includes the shared Phase 1 scripts", () => {
    for (const s of ["quickcheck-loader.ts", "code-copy.ts", "study-shell.ts"]) {
      expect(pageSrc).toContain(`<script src="../../../scripts/${s}"></script>`);
    }
  });

  it("labels the gradient CTA with the gradient's own label token", () => {
    const cta = ruleFor(pageCss, ".study-page .sp-cta");
    expect(cta!.body).toMatch(/var\(--grad-primary\)/);
    expect(cta!.body).toMatch(/color:\s*var\(--color-on-grad\)/);
  });
});
