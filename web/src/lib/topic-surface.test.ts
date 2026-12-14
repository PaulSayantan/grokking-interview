/**
 * Guards the /topic HUB surface on Direction C "Command" (CONTRACT.md §15.12, Task 2.2)
 * — specifically the failures that leave the page building, rendering and looking
 * almost right.
 *
 * RE-BASELINED for Task 2.2. The atlas junction (§13.4: the spine, the position meter,
 * the two hairline ports, the rail manifest) is gone, and so are the pins on its markup
 * (`.atl` selectors, `--atl-*` tokens, the meter's label, `is-here`, the
 * Covered / No record legend). The invariants that outlive it are re-asserted on the
 * new markup, one group each:
 *
 *  1. THE PAGE'S OWN CSS DISCIPLINE. Every selector names `.topic-page`, no colour
 *     literal, nothing on `:root`, every token it reads exists, no atlas residue.
 *  2. HONESTY (spec §5, which supersedes §13.4's "no per-stop state"). A row may say
 *     only the five words `Interview ready` / `Shaky` / `Needs review` / `Read` /
 *     `Not marked`, and before a store is read (with JS off, forever) it says NOTHING:
 *     `data-status="unknown"`, no glyph, an empty status span, an em-dash readiness.
 *  3. IDEMPOTENT HYDRATION — the §13.4 lesson. A label edited in place doubled itself
 *     on all 460 pages because the pass runs twice on a cold load. Every write is a
 *     whole value from build-time facts plus the stores, and no accessible name is set
 *     by script at all.
 *  4. THE COUNT GATE. The per-section question column is dropped, never printed as 0,
 *     when the tally is not exact.
 *  5. THE `[hidden]` SPECIFICITY TRAP on the drill route.
 *  6. THE WITHDRAWN ACCELERATORS. No key binding, no keycap, no aria-keyshortcuts.
 *  7. THE SHELL AND THE FLASHCARDS CONTRACT: `layout="app"`, crumbs, topic, the
 *     header switch, and the `data-pool` hooks the flashcards action reads.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { getDomainSequence } from "./catalog";

/**
 * EVERY assertion below runs against COMMENT-STRIPPED source: the file documents the
 * very strings this test proves are absent ("not visited", `aria-keyshortcuts`, the
 * atlas class names). Matching a doc comment would fail an honest implementation and,
 * worse, pass a dishonest one whose comment happened to be deleted.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !/^\s*(\/\/|\*)/.test(l))
    .join("\n");
}

function raw(path: string): string {
  return readFileSync(fileURLToPath(new URL(path, import.meta.url)), "utf8");
}
function source(path: string): string {
  return stripComments(raw(path));
}

const pageSrc = source("../pages/topic/[domain]/[slug].astro");
const globalCss = raw("../styles/global.css");

/** The `<style is:global>` body of a source file. */
function styleBlock(src: string, what: string): string {
  const open = src.lastIndexOf("<style is:global>");
  expect(open, `${what} must carry a <style is:global> block`).toBeGreaterThan(-1);
  const close = src.lastIndexOf("</style>");
  expect(close).toBeGreaterThan(open);
  return src.slice(open + "<style is:global>".length, close);
}

const pageCss = styleBlock(pageSrc, "the /topic page");

interface Rule {
  selector: string;
  body: string;
}
/** Every `selector { declarations }` pair, walking straight through `@media`. */
function rules(src: string): Rule[] {
  const out: Rule[] = [];
  for (const m of src.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue; // an @media/@supports opener
    out.push({ selector, body: m[2] });
  }
  return out;
}
function hasRule(src: string, needle: string): boolean {
  return rules(src).some((r) => r.selector.includes(needle));
}
/** The rules whose selector ENDS with `sel` (a `:hover` variant does not). */
function rulesFor(sel: string): Rule[] {
  return rules(pageCss).filter((r) => r.selector.split(",").some((s) => s.trim().endsWith(sel)));
}

/** The markup half: frontmatter, the style block and every `<script>` body removed. */
const pageMarkup = (() => {
  const end = pageSrc.indexOf("---", 3);
  return pageSrc
    .slice(end + 3)
    .replace(/<script>[\s\S]*?<\/script>/g, "")
    .replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
})();
/** The frontmatter only — the build-time half. */
const pageFrontmatter = pageSrc.slice(0, pageSrc.indexOf("---", 3));
/** Every `<script>` body on the page, concatenated. */
const pageScripts = [...pageSrc.matchAll(/<script>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1])
  .join("\n");

/** The body of the one hydration function. */
const hydrateBody = (() => {
  const at = pageScripts.indexOf("function hydrateTopic(");
  expect(at, "the hydration pass `hydrateTopic` is missing").toBeGreaterThan(-1);
  const open = pageScripts.indexOf("{", pageScripts.indexOf(")", at));
  let depth = 0;
  for (let i = open; i < pageScripts.length; i++) {
    if (pageScripts[i] === "{") depth++;
    else if (pageScripts[i] === "}" && --depth === 0) return pageScripts.slice(open, i + 1);
  }
  throw new Error("unterminated hydrateTopic");
})();

// --- 1. the page's own CSS discipline -------------------------------------

describe("the /topic stylesheet keeps to its own page (§15.12)", () => {
  it("every selector names `.topic-page`, so nothing leaks after a ClientRouter swap", () => {
    const all = rules(pageCss);
    expect(all.length).toBeGreaterThan(40);
    for (const r of all) {
      for (const part of r.selector.split(",")) {
        expect(part, `"${part.trim()}" can leak off this page`).toMatch(/\.topic-page\b/);
      }
    }
  });

  it("no colour literal anywhere — both themes come from the global tokens", () => {
    expect(pageCss).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(pageCss).not.toMatch(/\b(rgba?|hsla?|oklch|oklab)\(/);
  });

  it("nothing is declared on :root, html or [data-theme=light] alone", () => {
    for (const r of rules(pageCss)) {
      expect(r.selector).not.toMatch(/^:root\b/);
      expect(r.selector).not.toMatch(/^html\b/);
      expect(r.selector).not.toMatch(/^\[data-theme="light"\]\s*$/);
    }
  });

  it("every var(--…) it reads is declared in global.css or on the page itself", () => {
    const declared = new Set(
      [...(globalCss + pageCss).matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]),
    );
    // Set from script, with an in-CSS fallback, so it is legitimately undeclared.
    declared.add("--tp-ready");
    const referenced = new Set([...pageCss.matchAll(/var\((--[a-z0-9-]+)/g)].map((m) => m[1]));
    expect(referenced.size).toBeGreaterThan(15);
    for (const name of referenced) {
      expect(declared.has(name), `var(${name}) resolves to nothing`).toBe(true);
    }
  });

  it("carries no atlas residue: no `.atl`, no `--atl-*`, no AtlasFoundation", () => {
    expect(pageSrc).not.toMatch(/AtlasFoundation/);
    expect(pageSrc).not.toMatch(/--atl-/);
    expect(pageMarkup).not.toMatch(/class(:list)?=\{?\[?"[^"]*\batl\b/);
    expect(pageCss).not.toMatch(/\.atl\b/);
    // The two atlas helpers the junction used for its spine and channel are gone too.
    expect(pageFrontmatter).not.toMatch(/atlasChannelStyle|atlasTrackPosition/);
  });

  it("declares no animation and no 3D transform (depth.css owns 3D, §14)", () => {
    expect(pageCss).not.toMatch(/(^|[;\s])animation\s*:/);
    expect(pageCss).not.toMatch(/rotate[XYZ3]?\(|perspective\(|translateZ|matrix3d|preserve-3d/);
  });

  it("every motion is gated on prefers-reduced-motion", () => {
    for (const m of pageCss.matchAll(/transition\s*:/g)) {
      const before = pageCss.slice(0, m.index);
      const gate = before.lastIndexOf("@media (prefers-reduced-motion: no-preference)");
      expect(gate, "a transition outside the reduced-motion gate").toBeGreaterThan(-1);
    }
  });
});

// --- 2. the reading contract is not disturbed ----------------------------

describe("the frozen reading contract survives this surface", () => {
  it("declares no reading-contract token and no .prose rule", () => {
    for (const frozen of ["--measure", "--measure-wide", "--prose-bleed", "--prose-body"]) {
      expect(pageCss, `${frozen} must not be re-declared here`).not.toMatch(
        new RegExp(`(^|[;{\\s])${frozen}\\s*:`),
      );
    }
    for (const r of rules(pageCss)) {
      expect(r.selector, "the hub has no business styling .prose").not.toMatch(/\.prose\b/);
    }
  });

  it("global.css is not where this surface lives", () => {
    expect(globalCss).not.toContain("tp-row");
    expect(globalCss).not.toContain("tp-hero");
    expect(globalCss).not.toContain("topic-page");
  });

  it("renders no second `<main>` — BaseLayout already owns the landmark", () => {
    expect(pageMarkup).not.toContain("<main");
  });
});

// --- 3. honesty: what the page may claim before a store is read -----------

describe("the page claims nothing about the reader until a store is read (spec §5)", () => {
  it("never uses the words the stores cannot justify", () => {
    const lower = pageSrc.toLowerCase();
    expect(lower).not.toContain("not visited");
    expect(lower).not.toContain("unread");
    expect(lower).not.toContain("mastered");
  });

  it("a row can say exactly the five status words, and nothing else", () => {
    const label = pageScripts.match(/STATUS_LABEL[^=]*=\s*\{([\s\S]*?)\}/);
    expect(label, "the status vocabulary map is missing").toBeTruthy();
    const words = [...label![1].matchAll(/:\s*"([^"]+)"/g)].map((m) => m[1]).sort();
    expect(words).toEqual(["Interview ready", "Needs review", "Not marked", "Read", "Shaky"]);
  });

  it("the three ratings come from ip:confidence, Read from ip:read, else Not marked", () => {
    expect(hydrateBody).toMatch(/readConfidence\(topicKey\)/);
    expect(hydrateBody).toMatch(/sectionsFor\(readStore\(READ_KEY\), topicKey\)/);
    expect(hydrateBody).toMatch(/c \?\? \(read\.has\(id\) \? "read" : "none"\)/);
  });

  it("every row ships `data-status=\"unknown\"` with an EMPTY status span", () => {
    const link = pageMarkup.slice(pageMarkup.indexOf('class="tp-row__link"'));
    const head = link.slice(0, link.indexOf("</a>"));
    expect(head).toContain('data-status="unknown"');
    expect(head).toMatch(/<span data-tp-status><\/span>/);
    // …and an unknown row draws no glyph, so colour cannot claim a state either.
    const unknown = rules(pageCss).find((r) => r.selector.includes('[data-status="unknown"]'));
    expect(unknown, "no rule hides the glyph of an unknown row").toBeTruthy();
    expect(unknown!.body).toMatch(/visibility:\s*hidden/);
  });

  it("the readiness figure ships as an em dash, not a zero", () => {
    for (const slot of ["data-tp-ready-n", "data-tp-ready-pct"]) {
      const m = pageMarkup.match(new RegExp(`${slot}[^>]*>([^<]*)<`));
      expect(m, `the ${slot} slot was not found`).toBeTruthy();
      expect(m![1].trim(), `${slot} ships a number nobody computed`).toBe("—");
    }
  });

  it("readiness counts only `ready` marks on sections that have a quick check", () => {
    expect(pageFrontmatter).toMatch(/rateable:\s*stop\.questionCount > 0/);
    expect(pageMarkup).toMatch(/data-tp-rateable=\{row\.rateable \? "" : undefined\}/);
    expect(hydrateBody).toMatch(/if \(c === "ready"\) ready \+= 1/);
  });

  it("the legend names all five words, and is withdrawn when no glyph can show", () => {
    for (const word of ["Interview ready", "Shaky", "Needs review", "Read", "Not marked"]) {
      expect(pageFrontmatter, `the legend is missing "${word}"`).toContain(`"${word}"`);
    }
    const noJs = pageCss.slice(pageCss.lastIndexOf("@media (scripting: none)"));
    expect(noJs).toMatch(/\.tp-legend/);
  });

  it("the drill route ships hidden; the Study and Practice routes do not", () => {
    /** The bare `hidden` attribute — `aria-hidden="true"` is a different thing. */
    const HIDDEN_ATTR = /(?<!aria-)\bhidden\b/;
    const anchor = (id: string) => {
      const from = pageMarkup.slice(pageMarkup.indexOf(`id="${id}"`));
      return from.slice(0, from.indexOf(">"));
    };
    expect(anchor("tp-route-drill")).toMatch(HIDDEN_ATTR);
    for (const id of ["tp-route-read", "tp-route-practice"]) {
      expect(anchor(id), `#${id} must not ship hidden`).not.toMatch(HIDDEN_ATTR);
    }
  });

  it("open questions print their SHAPE only — the prompt text stays on /study (§11)", () => {
    // The reveal UI earns each prompt by reading its section; printing them here would
    // hand every reader the whole set before the first word.
    expect(pageSrc).not.toMatch(/renderPromptMarkdown|\.prompt\b|set:html/);
    expect(pageFrontmatter).toMatch(/sectionOwners\(headings\)/);
    expect(pageMarkup).toMatch(/\{s\.kinds\.join\(" · "\)\}/);
  });
});

// --- 4. idempotent hydration (the §13.4 aria-label lesson) ----------------

describe("hydration is idempotent at any number of passes", () => {
  it("runs on `astro:page-load` AND directly, behind a once-per-window guard", () => {
    expect(pageScripts).toMatch(/addEventListener\("astro:page-load", hydrateTopic\)/);
    expect(pageScripts).toMatch(/\n\s*hydrateTopic\(\);\s*$/);
    expect(pageScripts).toMatch(/if \(!w\.__ipTopicHub\) \{\s*w\.__ipTopicHub = true;/);
  });

  it("never reads or writes an accessible-name attribute", () => {
    // A row's name is its server text plus one status span replaced whole; there is
    // no label for a second pass to find and extend.
    expect(pageScripts).not.toMatch(/getAttribute\(\s*["']aria-label["']\s*\)/);
    expect(pageScripts).not.toMatch(/setAttribute\(\s*["']aria-(label|describedby)["']/);
    expect(pageScripts).not.toMatch(/\.ariaLabel\b/);
  });

  it("no write appends to, trims or derives from the DOM state it finds", () => {
    expect(pageScripts).not.toMatch(/(textContent|innerHTML|innerText)\s*\+=/);
    expect(pageScripts).not.toMatch(/\.slice\(0,\s*-1\)|indexOf\("Coverage"\)/);
    expect(pageScripts).not.toMatch(/innerHTML\s*=/);
    // Text is READ nowhere: every value comes from data-* attributes or a store.
    expect(hydrateBody).not.toMatch(/\.(textContent|innerText)\s*(\)|;|\|\||\?\?|\.)/);
    for (const m of pageScripts.matchAll(/classList\.toggle\(([^)]*)\)/g)) {
      expect(m[1], `classList.toggle(${m[1]}) flips on a second pass`).toContain(",");
    }
  });

  it("the status text is a whole value from the vocabulary, not an edit", () => {
    expect(hydrateBody).toMatch(/out\.textContent = `, \$\{STATUS_LABEL\[status\]\}`/);
    expect(hydrateBody).toMatch(/link\.dataset\.status = status/);
  });

  it("each store is read ONCE per pass, never per row", () => {
    expect((hydrateBody.match(/readConfidence\(/g) ?? []).length).toBe(1);
    expect((hydrateBody.match(/readStore\(/g) ?? []).length).toBe(1);
    expect((hydrateBody.match(/missedCount\(/g) ?? []).length).toBe(1);
    expect(hydrateBody).not.toMatch(/readAnswers\(/);
  });
});

// --- 5. the manifest shows what is real and nothing more ------------------

describe("the section manifest (§4.2.1, the count gate)", () => {
  it("row TEXT comes from the heading, never rebuilt from the slug (§6)", () => {
    expect(pageFrontmatter).toMatch(/text:\s*stop\.text/);
    expect(pageFrontmatter).toMatch(/id:\s*stop\.slug/);
    expect(pageMarkup).toMatch(/\{row\.text\}/);
  });

  it("every row deep-links into the read at its own anchor", () => {
    expect(pageFrontmatter).toMatch(/studyHref = `\/study\/\$\{topicKey\}`/);
    expect(pageMarkup).toMatch(/href=\{`\$\{studyHref\}#\$\{row\.id\}`\}/);
  });

  it("the count column is DROPPED, never printed as 0, when the tally is not exact", () => {
    expect(pageFrontmatter).toMatch(
      /showStopCounts\s*=\s*exact\s*&&\s*counted\s*===\s*subtopic\.questionCount/,
    );
    expect(pageFrontmatter, "a per-topic gate is what let a false zero through").not.toMatch(
      /showStopCounts\s*=\s*counted\s*>\s*0/,
    );
    expect((pageMarkup.match(/\{showStopCounts &&/g) ?? []).length).toBe(1);
    expect(pageMarkup).toMatch(/"tp-rows--noq": !showStopCounts/);
    const noq = rules(pageCss).find((r) => r.selector.includes(".tp-rows--noq"));
    expect(noq, "no grid for the count-less list").toBeTruthy();
    expect(noq!.body).toMatch(/grid-template-columns:[^;]*minmax\(0, 1fr\) 14px\s*;/);
  });

  it("the manifest and the study route read the same headings, so they cannot disagree", () => {
    expect(pageFrontmatter).toMatch(/await render\(entry\)\)\.headings/);
    expect(pageFrontmatter).toMatch(/sectionManifest\(domainData\.slug, subtopic\.slug, headings\)/);
    const study = source("../pages/study/[domain]/[slug].astro");
    expect(study).toMatch(/await render\(entry\)/);
    expect(study).toMatch(/manifest\.exact && manifest\.counted === questionCount/);
  });

  it("the count keeps its accessible text at every width", () => {
    expect(pageCss).not.toMatch(/tp-row__q[^{]*\{[^}]*display:\s*none/);
    expect(pageMarkup).toMatch(/showStopCounts \? `, \$\{qPhrase\(row\.questions\)\}` : ""/);
  });
});

// --- 6. the `[hidden]` specificity trap ---------------------------------

describe("`hidden` beats these display rules, or the attribute lies", () => {
  it("the drill route sets display, so it carries a [hidden] companion", () => {
    const drill = rulesFor(".tp-drill").find((r) => /display\s*:/.test(r.body));
    expect(drill, ".tp-drill no longer sets display (then drop the companion)").toBeTruthy();
    const companion = rules(pageCss).find((r) => r.selector === ".topic-page .tp-drill[hidden]");
    expect(companion, "no .tp-drill[hidden] companion rule").toBeTruthy();
    expect(companion!.body).toMatch(/display:\s*none/);
  });

  it("the script hides with the ATTRIBUTE, not a class", () => {
    expect(hydrateBody).toMatch(/drill\.hidden = missed === 0/);
    expect(pageScripts).not.toMatch(/classList\.(add|toggle)\("hidden"/);
  });
});

// --- 7. the WITHDRAWN accelerators stay withdrawn ------------------------

describe("the withdrawn R/P/D accelerators cannot come back (§13.1, WCAG 2.1.4)", () => {
  it("keeps all three routes as ordinary anchors", () => {
    for (const id of ["tp-route-read", "tp-route-practice", "tp-route-drill"]) {
      expect(pageMarkup, `#${id} route anchor went missing`).toMatch(
        new RegExp(`<a\\b[^>]*id="${id}"`),
      );
    }
  });

  it("declares no ROUTES map and binds no keydown at all", () => {
    expect(pageScripts).not.toMatch(/\bROUTES\b/);
    expect(pageScripts).not.toMatch(/\bonRouteKey\b|\bannounceRouteKeys\b|\binEditable\b/);
    expect(pageScripts).not.toMatch(/__atl\w*Keys/);
    expect(pageScripts).not.toMatch(/addEventListener\(\s*["']key(down|up|press)["']/);
    // (`e.key` appears once, legitimately: a StorageEvent's key in the storage handler.)
    expect(pageScripts).not.toMatch(/KeyboardEvent|\.keyCode\b|\.code\b|\.which\b/);
  });

  it("prints no keycap and claims no aria-keyshortcuts", () => {
    expect(pageMarkup).not.toMatch(/<kbd\b/);
    expect(pageMarkup).not.toMatch(/atl-kbd/);
    expect(pageMarkup).not.toContain("aria-keyshortcuts");
    expect(pageScripts).not.toContain("aria-keyshortcuts");
  });
});

// --- 8. the shell and the flashcards contract -----------------------------

describe("the Command shell and the three CTAs (Task 2.2)", () => {
  it("takes the app layout, the breadcrumb and the topic (the rail's Study/Practice)", () => {
    expect(pageMarkup).toMatch(/layout="app"/);
    expect(pageMarkup).toMatch(/crumbs=\{\[/);
    expect(pageMarkup).toMatch(/\{ label: "Catalog", href: "\/catalog" \}/);
    expect(pageMarkup).toMatch(/topic=\{\{ domain: domainData\.slug, slug: subtopic\.slug/);
  });

  it("puts the Study / Practice switch in `header-actions`, with neither current", () => {
    const sw = pageMarkup.slice(pageMarkup.indexOf("<SurfaceSwitch"));
    const tag = sw.slice(0, sw.indexOf("/>"));
    expect(tag).toMatch(/slot="header-actions"/);
    expect(tag).toMatch(/variant="header"/);
    expect(tag).not.toMatch(/current=/);
    const comp = source("../components/SurfaceSwitch.astro");
    expect(comp, "SurfaceSwitch must accept an omitted `current`").toMatch(/current\?:/);
  });

  it("Study is the gradient CTA; Practice and Flashcards are the plain ones", () => {
    expect(pageMarkup).toMatch(/class="tp-btn tp-btn--grad" id="tp-route-read"/);
    expect(pageMarkup).toMatch(/class="tp-btn" id="tp-route-practice"/);
    const grad = rulesFor(".tp-btn--grad")[0];
    expect(grad.body).toMatch(/var\(--grad-primary\)/);
    expect(grad.body).toMatch(/color:\s*var\(--color-on-grad\)/);
  });

  it("the outermost wrapper carries the study page's pool hooks, so the deck works", () => {
    const tag = pageMarkup.slice(pageMarkup.indexOf('class="topic-page"'));
    const open = tag.slice(0, tag.indexOf(">"));
    expect(open).toMatch(/data-topic=\{topicKey\}/);
    expect(open).toMatch(/data-pool=\{`\/questions\/\$\{domainData\.slug\}\/\$\{subtopic\.slug\}\.slim\.json`\}/);
    expect(open).toMatch(/data-explanations=\{`\/questions\/\$\{domainData\.slug\}\/_explanations\.json`\}/);
    // tools.ts enables `flashcards` off exactly this lookup (§15.7).
    expect(source("../scripts/tools.ts")).toMatch(/document\.querySelector<HTMLElement>\("\[data-pool\]"\)/);
  });

  it("Flashcards is a real button that runs the registered action through `ip:action`", () => {
    const btn = pageMarkup.slice(pageMarkup.lastIndexOf("<button", pageMarkup.indexOf('data-tp-action="flashcards"')));
    const tag = btn.slice(0, btn.indexOf(">"));
    expect(tag).toMatch(/type="button"/);
    expect(tag).toMatch(/data-tp-action="flashcards"/);
    expect(tag).toMatch(/aria-haspopup="dialog"/);
    // Not `data-action`: BaseLayout's rail delegate owns that attribute, and a widened
    // delegate would then fire the action twice.
    expect(tag).not.toMatch(/\bdata-action=/);
    expect(pageScripts).toMatch(
      /document\.dispatchEvent\(new CustomEvent\("ip:action", \{ detail: \{ id \} \}\)\)/,
    );
    // The island cannot load without scripting, so the button is not offered then.
    const noJs = rules(pageCss).find(
      (r) => r.selector === ".topic-page .tp-btn--flash" && /display:\s*none/.test(r.body),
    );
    expect(noJs, "Flashcards stays on screen with scripting off").toBeTruthy();
  });
});

// --- 9. mobile, targets and the topic number ------------------------------

describe("mobile and touch targets", () => {
  it("every row, button and card floors at 44px", () => {
    for (const sel of [
      ".tp-btn",
      ".tp-drill",
      ".tp-row__link",
      ".tp-oq__link",
      ".tp-onward",
      ".tp-prev__link",
    ]) {
      const matching = rulesFor(sel);
      expect(matching.length, `${sel} has no rule`).toBeGreaterThan(0);
      expect(
        matching.some((x) => /min-height:\s*44px/.test(x.body)),
        `${sel} does not floor at 44px`,
      ).toBe(true);
    }
  });

  it("nothing can widen the page at 320px", () => {
    const link = rulesFor(".tp-row__link").find((r) => /grid-template-columns/.test(r.body))!;
    expect(link.body).toMatch(/minmax\(0, 1fr\)/);
    const grid = rulesFor(".tp-grid").find((r) => /grid-template-columns/.test(r.body))!;
    expect(grid.body).toMatch(/minmax\(0, 1fr\)/);
    // Long titles and headings break rather than push (an 86-character topic title
    // exists today).
    for (const sel of [".tp-title", ".tp-row__t", ".tp-onward__title"]) {
      expect(rulesFor(sel)[0].body, `${sel} can overflow`).toMatch(/overflow-wrap:\s*anywhere/);
    }
    // Pixel widths are legal for marks (a 14px glyph, a 7px dot) and never for
    // layout: anything three digits or more would out-measure a 320px content box.
    for (const r of rules(pageCss)) {
      expect(r.body, `${r.selector} pins a layout width in px`).not.toMatch(
        /(^|[;\s])(min-|max-)?width:\s*[1-9]\d{2,}px/,
      );
    }
  });
});

describe("topic numbering agrees with /domain and /study", () => {
  it("comes from the flattened domain sequence, not from group position", () => {
    expect(pageFrontmatter).toMatch(/getDomainSequence\(domainData\.slug\)/);
    expect(pageFrontmatter).not.toMatch(/subtopic\.position/);
  });

  it("system-design's 7 groups produce one continuous 1..94, not seven 1..n", () => {
    const seq = getDomainSequence("system-design");
    expect(seq.length).toBeGreaterThan(90);
    expect(seq.filter((e) => e.subtopic.position === 1).length).toBeGreaterThan(1);
    expect(new Set(seq.map((e) => e.subtopic.slug)).size).toBe(seq.length);
  });

  it("pads to two digits, and says it the way /study does", () => {
    expect(pageFrontmatter).toMatch(/padStart\(2, "0"\)/);
    expect(pageFrontmatter).toMatch(/positionLine = `Topic \$\{legNo\} of \$\{pad\(legTotal\)\}`/);
  });

  it("builds every number + word phrase as one string (§13.4 failure mode 2)", () => {
    // `{n} {word}` as two adjacent expressions once rendered "15sections".
    expect(pageMarkup).not.toMatch(/\}\s+\{\w*(Word|word)\}/);
    for (const phrase of ["stopPhrase", "questionsPhrase", "minutesPhrase", "mfMeta"]) {
      expect(pageFrontmatter).toMatch(new RegExp(`const ${phrase} =`));
    }
  });
});

// --- 10. heading order and landmarks -------------------------------------

describe("heading order and landmarks", () => {
  it("has exactly one h1 and no skipped level", () => {
    expect((pageMarkup.match(/<h1\b/g) ?? []).length).toBe(1);
    expect((pageMarkup.match(/<h4\b/g) ?? []).length).toBe(0);
    expect((pageMarkup.match(/<h2\b/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect((pageMarkup.match(/<h3\b/g) ?? []).length).toBeGreaterThanOrEqual(1);
  });

  it("every labelled section points `aria-labelledby` at a real heading", () => {
    const ids = [...pageMarkup.matchAll(/aria-labelledby="([^"]+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    for (const id of ids) {
      expect(pageMarkup, `nothing carries id="${id}"`).toMatch(new RegExp(`<h[1-6][^>]*id="${id}"`));
    }
  });

  it("the onward route never dead-ends: next topic, else the next domain", () => {
    expect(pageMarkup).toMatch(/\{next \?/);
    expect(pageMarkup).toMatch(/href=\{`\/domain\/\$\{nextDomainData\.slug\}`\}/);
    expect((pageMarkup.match(/id="tp-route-next"/g) ?? []).length).toBe(2); // two arms, one renders
    expect(pageMarkup).toMatch(/payoffHref \?\? `\/topic\/\$\{domainData\.slug\}\/\$\{next\.subtopic\.slug\}`/);
  });
});
