/**
 * Guards the /domain INDEX surface (Direction C "Command", CONTRACT.md §15.11) — the
 * failures that leave the page building, rendering and looking almost right.
 *
 * Re-baselined in Phase 2 (Task 2.1): the page left `.atl` (§13.3, the atlas itinerary,
 * is superseded), so the `.atl`-specific checks (rule 1's prefix, `--atl-*` resolution,
 * channel-as-text, the 3:1 node ring, the one `.atl-in`, the coverage meter) are replaced
 * by their C equivalents. Every INTENT is kept, group for group:
 *
 *  1. DISCIPLINE. Every selector is page-scoped, no colour hex, every `var()` resolves to
 *     a token something actually declares, one orange, and 3D lives in depth.css.
 *  2. THE READING CONTRACT is not this surface's business.
 *  3. HONESTY. §13.2 forbids shipping state the app cannot compute. Before the answer
 *     store is read (with JS off, forever) a glyph is an em dash, the mastered figure is
 *     an em dash, the drill route is hidden and the CTA is build-time truth ("Start" at
 *     topic 01). After it, a topic with no answers says `No record`, never "not started"
 *     or "not visited".
 *  4. THE `[hidden]` TRAP. A (0,2,0) display rule beats the global `[hidden]` reset
 *     (0,1,0), so every attribute-hidden class needs a companion rule.
 *  5. THE WITHDRAWN ACCELERATORS. `R`/`P`/`D` (WCAG 2.1.4) cannot come back.
 *  6. ONE READ. `computeMastery()` once per hydration pass; no per-row store call. 44px
 *     targets, and the two real overflow bugs found in Chromium stay fixed.
 *  7. NUMBERING comes from the domain's flattened sequence.
 *  8. THE OUTLINE: one h1, no skipped level, labelled sections name headings.
 *  9. THE C LAYOUT and the Continue rule, hydrated from build-time attributes only.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * EVERY assertion below runs against COMMENT-STRIPPED source: both files document the
 * very strings this file proves are absent ("not visited", `missedCount`,
 * `aria-keyshortcuts`). Matching a doc comment would fail an honest implementation and
 * pass a dishonest one whose comment happened to be deleted.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
}

function read(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}
function source(path: string): string {
  return stripComments(read(path));
}

const pageSrc = source("../pages/domain/[domain].astro");
const legSrc = source("../components/SubtopicCard.astro");
const globalCssRaw = read("../styles/global.css");

/** The `<style is:global>` body of a source file. */
function styleBlock(raw: string, what: string): string {
  const open = raw.lastIndexOf("<style is:global>");
  expect(open, `${what} must carry a <style is:global> block`).toBeGreaterThan(-1);
  const close = raw.lastIndexOf("</style>");
  expect(close).toBeGreaterThan(open);
  return raw.slice(open + "<style is:global>".length, close);
}

const pageCss = styleBlock(pageSrc, "the /domain page");
const legCss = styleBlock(legSrc, "SubtopicCard");
const surfaceCss = pageCss + "\n" + legCss;

interface Rule {
  selector: string;
  body: string;
}
function rules(source: string): Rule[] {
  const out: Rule[] = [];
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue; // an @media/@supports opener
    out.push({ selector, body: m[2] });
  }
  return out;
}
function hasRule(source: string, needle: string): boolean {
  return rules(source).some((r) => r.selector.includes(needle));
}
/** The FIRST rule whose selector ends with `tail` (the base rule, before any @media). */
function ruleEnding(source: string, tail: string): Rule {
  const found = rules(source).find((r) => r.selector.endsWith(tail));
  if (!found) throw new Error(`no rule ending with ${tail}`);
  return found;
}

/** The markup half: frontmatter, the style block and every `<script>` body removed. */
const pageMarkup = (() => {
  const end = pageSrc.indexOf("---", 3);
  return pageSrc
    .slice(end + 3)
    .replace(/<script>[\s\S]*?<\/script>/g, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
})();
const legMarkup = (() => {
  const end = legSrc.indexOf("---", 3);
  return legSrc.slice(end + 3).replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
})();
/** The frontmatter only. */
const pageFrontmatter = pageSrc.slice(0, pageSrc.indexOf("---", 3));
/** Every `<script>` body on the page, concatenated. */
const pageScripts = [...pageSrc.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1])
  .join("\n");

// --- 1. discipline --------------------------------------------------------

describe("the /domain surface keeps the C authoring discipline", () => {
  it("every selector is scoped to `.domain-page` (re-baselined from `.atl`)", () => {
    // `is:global` blocks outlive a ClientRouter navigation, so an unscoped rule would
    // restyle the next page.
    for (const r of rules(surfaceCss)) {
      expect(r.selector, `${r.selector} is not scoped to the page`).toContain(".domain-page");
    }
  });

  it("no colour hex anywhere — the light theme would be wrong", () => {
    for (const r of rules(surfaceCss)) {
      expect(r.body, `${r.selector} hardcodes a colour`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it("nothing is declared on :root, html or [data-theme] alone", () => {
    // `html[data-zen="on"] .domain-page …` is fine: it still names the page.
    for (const r of rules(surfaceCss)) {
      for (const part of r.selector.split(",")) {
        expect(part.trim()).not.toMatch(/^(:root|html(\[[^\]]*\])?|\[data-theme[^\]]*\])$/);
      }
    }
  });

  it("left the atlas foundation: no `.atl`, no `--atl-*`, no AtlasFoundation", () => {
    expect(pageSrc).not.toContain("AtlasFoundation");
    expect(pageMarkup).not.toMatch(/class="[^"]*\batl\b/);
    expect(legMarkup).not.toMatch(/class="[^"]*\batl\b/);
    expect(surfaceCss).not.toMatch(/\.atl\b|--atl-/);
    expect(pageSrc).not.toContain("atlasChannelStyle");
  });

  it("every var(--…) it reaches for is a token something declares", () => {
    const declaredIn = (src: string) =>
      [...src.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]);
    const declared = new Set([
      ...declaredIn(globalCssRaw),
      ...declaredIn(read("../layouts/BaseLayout.astro")), // --hdr-h
      ...declaredIn(surfaceCss), // --dm-mono
    ]);
    const referenced = new Set(
      [...surfaceCss.matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1]),
    );
    expect(referenced.size).toBeGreaterThan(10);
    for (const name of referenced) {
      expect(declared.has(name), `var(${name}) resolves to nothing`).toBe(true);
    }
  });

  it("one orange: no per-track channel, and gradient fills carry --color-on-grad", () => {
    // Spec §2.3 / §15.2: one orange, and the two-token label rule.
    expect(surfaceCss).not.toMatch(/var\(--accent-[a-z]+\)/);
    expect(surfaceCss).not.toMatch(/--topic-accent/);
    const cta = ruleEnding(pageCss, ".dm-cta");
    expect(cta.body).toMatch(/var\(--grad-primary\)/);
    expect(cta.body).toMatch(/color:\s*var\(--color-on-grad\)/);
  });

  it("declares no animation and no 3D transform — the depth layer lives in depth.css", () => {
    expect(surfaceCss).not.toMatch(/(^|[;\s])animation\s*:/);
    for (const banned of ["rotate", "perspective(", "translateZ", "matrix3d", "preserve-3d"]) {
      expect(surfaceCss, `${banned} belongs in depth.css`).not.toContain(banned);
    }
  });
});

// --- 2. the reading contract is not disturbed -----------------------------

describe("the frozen reading contract survives this surface", () => {
  it("declares no reading-contract token and no .prose rule", () => {
    for (const frozen of ["--measure", "--measure-wide", "--prose-bleed", "--prose-body"]) {
      expect(surfaceCss, `${frozen} must not be re-declared here`).not.toMatch(
        new RegExp(`(^|[;{\\s])${frozen}\\s*:`),
      );
    }
    for (const r of rules(surfaceCss)) {
      expect(r.selector, "the index has no business styling .prose").not.toMatch(/\.prose\b/);
    }
  });

  it("global.css is not where this surface lives", () => {
    expect(globalCssRaw).not.toContain("dm-row");
    expect(globalCssRaw).not.toContain("domain-page");
  });
});

// --- 3. honesty: what the page may claim before a store is read -----------

describe("the page claims nothing about the reader until the store is read", () => {
  it("never uses the words the answer store cannot justify", () => {
    // An empty answer map means "nothing recorded on this device", not "never done".
    for (const src of [pageSrc, legSrc]) {
      expect(src.toLowerCase()).not.toContain("not visited");
      expect(src.toLowerCase()).not.toContain("not started");
      expect(src.toLowerCase()).not.toContain("unread");
    }
    expect(pageScripts).toContain('none: "No record"');
  });

  it("names the four mastery levels in words, so colour is never the only carrier", () => {
    // Re-baselined from the atlas legend (Covered / Last here / No record).
    for (const word of ["Mastered", "Familiar", "Attempted", "No record"]) {
      expect(pageFrontmatter, `the legend is missing "${word}"`).toContain(`"${word}"`);
    }
    expect(pageMarkup).toMatch(/class="dm-legend"/);
    // …and each level is a different SHAPE in the sprite, not just a colour.
    for (const level of ["mastered", "familiar", "attempted", "none"]) {
      expect(pageMarkup).toContain(`id="dm-g-${level}"`);
    }
  });

  it("ships the derived figure as an em dash, not a zero", () => {
    // Re-baselined: `data-dm-covered` / `data-dm-missed` -> `data-dm-mastered`.
    const m = pageMarkup.match(/data-dm-mastered[^>]*>([^<]*)</);
    expect(m, "data-dm-mastered slot not found").toBeTruthy();
    expect(m![1].trim(), "the mastered chip ships a number nobody computed").toBe("—");
  });

  it("a row's mastery glyph ships unknown: an em dash and an EMPTY label", () => {
    // Re-baselined from the meter's "Coverage not loaded." aria-label.
    expect(legMarkup).toMatch(/data-dm-mastery data-level="unknown"/);
    expect(legMarkup).toMatch(/class="dm-row__dash" aria-hidden="true">—</);
    expect(legMarkup).toMatch(/<span class="sr-only" data-dm-mastery-label><\/span>/);
    // While unknown the glyph is not drawn, so nothing reads as "No record" yet.
    expect(
      hasRule(legCss, '.dm-row__m[data-level="unknown"] .dm-g'),
      "the unknown state must hide the glyph",
    ).toBe(true);
    // …and the script replaces both once it knows.
    expect(pageScripts).toMatch(/slot\.dataset\.level = level/);
  });

  it("the review-missed route ships hidden and the Start route does not", () => {
    const drill = pageMarkup.slice(pageMarkup.indexOf('id="dm-route-drill"'));
    expect(drill.slice(0, drill.indexOf(">"))).toContain("hidden");
    // Topic 01 is build-time truth (re-baselined from "Start at leg 01").
    const cta = pageMarkup.slice(pageMarkup.indexOf('id="dm-route-resume"'));
    const tag = cta.slice(0, cta.indexOf(">"));
    expect(tag).not.toContain("hidden");
    expect(tag).toContain("href={`/topic/${domainData.slug}/${first.slug}`}");
    expect(cta).toMatch(/data-dm-resume-verb>Start</);
    expect(cta).toMatch(/data-dm-resume-n>01</);
  });

  it("a row ships a question count and nothing personal", () => {
    const q = legMarkup.slice(legMarkup.indexOf('class="dm-row__q"'));
    const cell = q.slice(0, q.indexOf("</span>\n"));
    expect(cell).toContain("questionCount.toLocaleString()");
    expect(cell).not.toMatch(/read|practis|missed|master/i);
  });
});

// --- 4. the `[hidden]` specificity trap ----------------------------------

describe("`hidden` beats these display rules, or the attribute lies", () => {
  it("every attribute-hidden element has its companion rule", () => {
    // The filter hides rows and groups; hydration reveals one tag; the drill and the
    // no-results line ship hidden.
    expect(hasRule(legCss, ".dm-row[hidden]")).toBe(true);
    expect(hasRule(legCss, ".dm-row__tag[hidden]")).toBe(true);
    expect(hasRule(pageCss, ".dm-group[hidden]")).toBe(true);
    expect(hasRule(pageCss, ".dm-noresults[hidden]")).toBe(true);
    expect(hasRule(pageCss, ".dm-ghost[hidden]")).toBe(true);
  });

  it("the scripts hide with the ATTRIBUTE, not a class", () => {
    expect(pageScripts).toMatch(/\.hidden\s*=/);
    expect(pageScripts).not.toMatch(/classList\.(add|toggle)\("hidden"/);
  });
});

// --- 5. the WITHDRAWN accelerators stay withdrawn -------------------------

/**
 * `R` resume / `P` practise / `D` drill were withdrawn: a document-level `keydown`
 * calling `a.click()` navigates the reader away, and WCAG 2.1.4 Character Key Shortcuts
 * (Level A) requires an off switch, a remap, or a focus-scoped component. See §13.1.
 */
describe("the withdrawn R/P/D accelerators cannot come back", () => {
  it("keeps all three routes as ordinary anchors", () => {
    for (const id of ["dm-route-resume", "dm-route-practice", "dm-route-drill"]) {
      expect(pageMarkup, `#${id} route anchor went missing`).toMatch(
        new RegExp(`<a[^>]*id="${id}"`),
      );
    }
  });

  it("declares no ROUTES map and binds no keydown at all", () => {
    expect(pageScripts).not.toMatch(/\bROUTES\b/);
    expect(pageScripts).not.toMatch(/\bonRouteKey\b|\bannounceRouteKeys\b|\binEditable\b/);
    expect(pageScripts).not.toMatch(/__atl\w*Keys/);
    expect(pageScripts).not.toMatch(/addEventListener\(\s*["']keydown["']/);
  });

  it("prints no keycap and claims no aria-keyshortcuts", () => {
    expect(pageMarkup).not.toMatch(/<kbd\b/);
    expect(legMarkup).not.toMatch(/<kbd\b/);
    expect(pageMarkup).not.toContain("aria-keyshortcuts");
    expect(pageScripts).not.toContain("aria-keyshortcuts");
  });
});

// --- 6. one read, and 44px everywhere -------------------------------------

describe("hydration reads the store once, and every target clears 44px", () => {
  it("calls computeMastery() exactly once and reads no other store", () => {
    // Re-baselined: one `readAnswers()` + one `readStore(READ_KEY)` -> one
    // `computeMastery()` (spec §4 Phase 2: the glyph comes from it). The reading
    // store is no longer consulted on this page.
    expect((pageScripts.match(/computeMastery\(\)/g) ?? []).length).toBe(1);
    expect(pageScripts).not.toMatch(/readAnswers\(|readStore\(|localStorage/);
  });

  it("no per-row store call survives anywhere", () => {
    // The regression this guards: `missedCount()` once per card (94 parses).
    expect(legSrc).not.toContain("missedCount");
    expect(legSrc).not.toContain("localStorage");
    expect(legSrc).not.toContain("@lib/progress");
    expect(pageScripts).not.toContain("missedCount");
  });

  it("SubtopicCard ships no client script at all", () => {
    expect(legSrc).not.toMatch(/<script/);
  });

  it("the row, the filter field and the group chips floor at 44px", () => {
    expect(ruleEnding(legCss, ".dm-row__link").body).toMatch(/min-height:\s*44px/);
    expect(ruleEnding(pageCss, ".dm-filter input").body).toMatch(/min-height:\s*44px/);
    expect(ruleEnding(pageCss, ".dm-groups__link").body).toMatch(/min-height:\s*44px/);
    // The Study/Practice icon links: 44px under a coarse pointer.
    expect(legCss).toMatch(
      /@media \(pointer: coarse\)\s*\{\s*\.domain-page \.dm-row__act\s*\{[^}]*width:\s*44px;[^}]*min-height:\s*44px/,
    );
  });

  it("nothing can widen the page at 320–390px", () => {
    expect(ruleEnding(legCss, ".dm-row__link").body).toMatch(
      /grid-template-columns:[^;]*minmax\(0, 1fr\)/,
    );
    expect(ruleEnding(legCss, ".dm-row__body").body).toMatch(/min-width:\s*0/);
    // Measured in Chromium (Task 2.1): an `auto` track grew to the CTA's nowrap title
    // and pushed /domain/docker to 441px at 390.
    expect(ruleEnding(pageCss, ".dm-actions").body).toMatch(
      /grid-template-columns:\s*minmax\(0, 1fr\)/,
    );
    // …and the chip row's `.sr-only` spans escaped its scroll clip (they resolved
    // against `.dm-panel__in`), widening the page to ~1300px at 390.
    const chips = ruleEnding(pageCss, ".dm-groups");
    expect(chips.body).toMatch(/position:\s*relative/);
    expect(chips.body).toMatch(/overflow-x:\s*auto/);
    expect(chips.body).toMatch(/overscroll-behavior-x:\s*contain/);
  });
});

// --- 7. the number is the DOMAIN's, not the group's -----------------------

describe("topic numbering", () => {
  it("comes from the flattened domain sequence, not from group position", () => {
    // `subtopic.position` restarts at 1 in each group, so system-design's seven groups
    // printed "01" seven times.
    expect(pageSrc).toContain("getDomainSequence");
    expect(legSrc).toMatch(/const \{ slug, title, questionCount \} = subtopic/);
    expect(legSrc).toMatch(/String\(index\)\.padStart\(2, "0"\)/);
    // (Markup and frontmatter only: the style block legitimately says `position:`.)
    const legNoCss = legSrc.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
    expect(legNoCss).not.toMatch(/\.position\b/);
  });

  it("tells a screen reader the topic's place in the whole domain", () => {
    expect(legSrc).toMatch(/Topic \{index\} of \{total\}/);
  });
});

// --- 8. the document outline ----------------------------------------------

describe("heading order and landmarks", () => {
  it("has exactly one h1 and no skipped level", () => {
    const levels = [...pageMarkup.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    let prev = 1;
    for (const l of levels.slice(1)) {
      expect(l, `heading level jumped from h${prev} to h${l}`).toBeLessThanOrEqual(prev + 1);
      prev = l;
    }
  });

  it("every labelled section points `aria-labelledby` at a real heading", () => {
    for (const m of pageMarkup.matchAll(/aria-labelledby="([^"]+)"/g)) {
      const id = m[1];
      expect(pageMarkup, `aria-labelledby="${id}" does not name a heading`).toMatch(
        new RegExp(`<h[1-6][^>]*id="${id}"`),
      );
    }
    // The per-group sections label themselves by their own h3.
    expect(pageMarkup).toMatch(/aria-labelledby=\{grouped \? `\$\{g\.anchor\}-h` : undefined\}/);
    expect(pageMarkup).toMatch(/<h3 class="dm-group__t" id=\{`\$\{g\.anchor\}-h`\}>/);
  });

  it("adds no second <main> — BaseLayout already owns the landmark", () => {
    expect(pageMarkup).not.toMatch(/<main\b/);
  });
});

// --- 9. the C layout, and the Continue rule --------------------------------

describe("the Command layout (§15.11)", () => {
  it("uses the app shell: layout, crumbs, the rail on Catalog", () => {
    expect(pageMarkup).toMatch(/layout="app"/);
    expect(pageMarkup).toMatch(/activeNav="catalog"/);
    expect(pageMarkup).toContain(
      'crumbs={[{ label: "Catalog", href: "/catalog" }, { label: domainData.title }]}',
    );
    // SEO and the static paths did not move.
    expect(pageMarkup).toMatch(/title=\{domainData\.title\}/);
    expect(pageMarkup).toMatch(/description=\{blurb\}/);
    expect(pageFrontmatter).toMatch(
      /getAuthoredDomains\(\)\.map\(\(d\) => \(\{ params: \{ domain: d\.slug \} \}\)\)/,
    );
  });

  it("the index panel is the route column: sticky under the header, --route-w, zen-hidden", () => {
    expect(pageMarkup).toMatch(/<aside class="dm-panel"[^>]*data-zen-hide/);
    const desktop = pageCss.slice(pageCss.indexOf("@media (min-width: 1024px) {\n    .domain-page .dm-panel {"));
    expect(desktop).toMatch(/position:\s*sticky/);
    expect(desktop).toMatch(/top:\s*var\(--hdr-h\)/);
    expect(desktop).toMatch(/height:\s*calc\(100dvh - var\(--hdr-h\)\)/);
    expect(pageCss).toMatch(/grid-template-columns:\s*var\(--route-w\) minmax\(0, 1fr\)/);
    expect(pageCss).toMatch(
      /html\[data-zen="on"\] \.domain-page \.dm-grid\s*\{\s*grid-template-columns:\s*minmax\(0, 1fr\)/,
    );
  });

  it("keeps the filter's ids, its live status line and its no-results line", () => {
    expect(pageMarkup).toMatch(/id="subtopic-filter"/);
    expect(pageMarkup).toMatch(/aria-describedby="filter-status"/);
    expect(pageMarkup).toMatch(/id="filter-status" role="status" aria-live="polite"/);
    expect(pageMarkup).toMatch(/id="no-results" hidden/);
    // Title-only matching on the build-time attribute, as before.
    expect(pageScripts).toMatch(/\(row\.dataset\.title \|\| ""\)\.includes\(q\)/);
  });

  it("binds each script once: the filter per input, the window listeners per window", () => {
    expect(pageScripts).toMatch(/if \(!root \|\| !input \|\| input\.dataset\.bound\) return;/);
    expect(pageScripts).toMatch(/__ipDomainPage/);
    expect((pageScripts.match(/addEventListener\("astro:page-load"/g) ?? []).length).toBe(2);
  });

  it("never derives state from the DOM: the scripts only WRITE textContent", () => {
    // Every read comes from the store or a build-time data-* attribute. A
    // `.textContent` that is not an assignment is a read of rendered text.
    const uses = [...pageScripts.matchAll(/\.textContent\b\s*(=*)/g)];
    expect(uses.length).toBeGreaterThan(3);
    for (const m of uses) {
      expect(m[1], "a script reads rendered text back").toBe("=");
    }
    for (const attr of ["data-dm-n", "data-dm-name", "data-topic-slug", "data-dm-group-key"]) {
      expect(legMarkup, `${attr} is the build-time source`).toContain(`${attr}=`);
    }
    expect(pageScripts).toMatch(/row\.dataset\.dmN/);
    expect(pageScripts).toMatch(/row\.dataset\.dmName/);
  });

  it("Continue is the first topic in order that is not mastered; Start when nothing is known", () => {
    expect(pageScripts).toMatch(/if \(level === "mastered"\) mastered\+\+;\s*else if \(target < 0\) target = i;/);
    expect(pageScripts).toMatch(/const verb = !known \? "Start" : allMastered \? "Revisit" : "Continue";/);
    expect(pageScripts).toMatch(/cta\.href = `\/topic\/\$\{domain\}\/\$\{row\.dataset\.topicSlug \|\| ""\}`/);
  });

  it("keeps the depth placement (spec D5): a shelf per group, depth from mastery", () => {
    expect(pageMarkup).toMatch(/<ol class="dm-rows d3-shelf">/);
    expect(legMarkup).toMatch(/class="dm-row d3-shelf__row"/);
    expect(pageScripts).toMatch(/li\.style\.setProperty\("--d3-depth"/);
  });

  it("each row links its topic, and has Study and Practice icon links with names", () => {
    expect(legMarkup).toContain("href={topicHref}");
    expect(legMarkup).toContain("href={`/study/${domain}/${slug}`}");
    expect(legMarkup).toContain("href={`/practice/${domain}/${slug}`}");
    expect(legMarkup).toContain("aria-label={`Study ${title}`}");
    expect(legMarkup).toContain("aria-label={`Practice ${title}`}");
  });

  it("ends in the whole-domain practice route and a named next domain", () => {
    expect(pageMarkup).toMatch(/<a class="dm-cta" id="dm-route-practice" href=\{practiceHref\}>/);
    expect(pageMarkup).toContain("Practice the whole domain");
    expect(pageMarkup).toMatch(/id="dm-route-next" href=\{`\/domain\/\$\{nextDomain\.slug\}`\}/);
    expect(pageFrontmatter).toContain("atlasNextDomain(domainData.slug)");
  });
});
