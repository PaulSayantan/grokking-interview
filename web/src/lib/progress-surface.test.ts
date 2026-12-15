/**
 * Guards the /progress DASHBOARD (Direction C "Command", CONTRACT.md §15.15, v2 after
 * the user's prototype): the failures that leave the page building, rendering and
 * looking almost right.
 *
 *  1. DISCIPLINE. Every selector is page-scoped, no colour hex, every `var()` resolves,
 *     one orange, and no 3D in the page (the matrix cells wear depth.css's shelf).
 *  2. HONESTY. §13.2 forbids shipping state the app cannot compute. Before the stores are
 *     read (with JS off, forever) every figure is an em dash, every cell is `unknown`
 *     with its title and no status, and the banner, the empty state, the review queue,
 *     the bars and the hints ship hidden. After the read a topic with no answers says
 *     `No record`, never "not started". None of the prototype's invented figures
 *     (readiness, velocity, simulated progress, bucketed heatmaps) is on the page.
 *  3. THE `[hidden]` TRAP. A (0,2,0) display rule beats the global `[hidden]` reset, so
 *     every attribute-hidden class needs a companion rule.
 *  4. NO KEYS (WCAG 2.1.4, §15.4).
 *  5. THE READS AND WRITES. The answer store is read twice per pass (never per cell),
 *     every metric comes from `@lib/insights`, the study-aid stores are read only
 *     through their `@lib/stores` accessors, and the page writes only through the two
 *     resets, `applyBackup` (behind its confirmation) and `writeViewPrefs`.
 *  6. IDEMPOTENT HYDRATION. Whole-value writes, nothing read back from rendered text,
 *     facts from build-time attributes, listeners bound once per window and controls
 *     once per element.
 *  7. THE ROUTES. The existing `?due=1` / `?review=1` CTAs, the topic and domain links,
 *     the study-aid links, and the new Up next / focus / drawer links.
 *  8. THE RESETS keep their ids, their confirmations and what they call.
 *  9. BACKUP AND RESTORE: export through `collectBackup`, import through `parseBackup`,
 *     an explicit Replace / Merge, errors in a `role="alert"` region.
 * 10. THE DRAWER AND THE VIEW: one native modal `<dialog>` with focus return; native
 *     radios and a select; the matrix toggle carries `aria-expanded`.
 * 11. LAYOUT. The app shell, one h1, no skipped level, 44px targets, 320px containment.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** Assertions run on COMMENT-STRIPPED source: the file documents strings it must not use. */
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

const raw = read("../pages/progress.astro");
const src = stripComments(raw);
const globalCssRaw = read("../styles/global.css");
const depthCss = read("../styles/depth.css");
const viewLib = read("./progress-view.ts");

const css = (() => {
  const open = src.lastIndexOf("<style is:global>");
  const close = src.lastIndexOf("</style>");
  return src.slice(open + "<style is:global>".length, close);
})();
const frontmatter = src.slice(0, src.indexOf("---", 3));
const markup = src
  .slice(src.indexOf("---", 3) + 3)
  .replace(/<script>[\s\S]*?<\/script>/g, "")
  .replace(/<style[^>]*>[\s\S]*?<\/style>/g, "");
const scripts = [...src.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join("\n");

interface Rule {
  selector: string;
  body: string;
}
function rules(source: string): Rule[] {
  const out: Rule[] = [];
  for (const m of source.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    if (selector.startsWith("@")) continue;
    out.push({ selector, body: m[2] });
  }
  return out;
}
function hasRule(source: string, needle: string): boolean {
  return rules(source).some((r) => r.selector.split(",").some((s) => s.trim().endsWith(needle)));
}
function ruleEnding(source: string, tail: string): Rule {
  const found = rules(source).find((r) => r.selector.endsWith(tail));
  if (!found) throw new Error(`no rule ending with ${tail}`);
  return found;
}
/** The opening tag that contains `needle`. */
function tagOf(needle: string): string {
  const at = markup.indexOf(needle);
  expect(at, `${needle} not found`).toBeGreaterThan(-1);
  return markup.slice(markup.lastIndexOf("<", at), markup.indexOf(">", at));
}

// --- 1. discipline --------------------------------------------------------

describe("the /progress surface keeps the C authoring discipline", () => {
  it("carries one <style is:global> block, and every selector names `.progress-page`", () => {
    expect(src.match(/<style is:global>/g)).toHaveLength(1);
    expect(rules(css).length).toBeGreaterThan(40);
    for (const r of rules(css)) {
      expect(r.selector, `${r.selector} is not scoped to the page`).toContain(".progress-page");
    }
  });

  it("no colour hex anywhere — the light theme would be wrong", () => {
    for (const r of rules(css)) {
      expect(r.body, `${r.selector} hardcodes a colour`).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
    expect(markup).not.toMatch(/#[0-9a-fA-F]{6}\b/);
  });

  it("every var(--…) it reaches for is a token something declares", () => {
    const declaredIn = (s: string) => [...s.matchAll(/(--[a-z0-9-]+)\s*:/gi)].map((m) => m[1]);
    const declared = new Set([
      ...declaredIn(globalCssRaw),
      ...declaredIn(read("../layouts/BaseLayout.astro")),
      ...declaredIn(css), // --pg-mono, --pg-cols
    ]);
    const referenced = new Set([...(css + markup).matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1]));
    expect(referenced.size).toBeGreaterThan(15);
    for (const name of referenced) {
      expect(declared.has(name), `var(${name}) resolves to nothing`).toBe(true);
    }
  });

  it("one orange: no per-domain accent, and the gradient CTA carries --color-on-grad", () => {
    expect(css + markup).not.toMatch(/var\(--accent-[a-z]+\)/);
    expect(frontmatter).not.toContain("domainAccent");
    const cta = ruleEnding(css, ".pg-cta");
    expect(cta.body).toMatch(/var\(--grad-primary\)/);
    expect(cta.body).toMatch(/color:\s*var\(--color-on-grad\)/);
  });

  it("declares no animation and no 3D transform — depth comes from depth.css's shelf", () => {
    expect(css).not.toMatch(/(^|[;\s])animation\s*:/);
    for (const banned of ["rotate", "perspective(", "translateZ", "matrix3d", "preserve-3d"]) {
      expect(css, `${banned} belongs in depth.css`).not.toContain(banned);
    }
    // The placement stays (spec D5): each matrix cell list is a shelf, each cell a row.
    expect(markup).toMatch(/<ol class="pg-cells d3-shelf">/);
    expect(markup).toMatch(/class="pg-cell d3-shelf__row"/);
    expect(scripts).toMatch(/li\.style\.setProperty\("--d3-depth", String\(DEPTH\[level\]\)\)/);
    expect(depthCss).toMatch(/\.d3-shelf__row\s*\{/);
  });

  it("every transition sits behind prefers-reduced-motion: no-preference", () => {
    const outside = css.replace(/@media \(prefers-reduced-motion: no-preference\) \{(?:[^{}]*\{[^{}]*\}|[^{}]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\})*[^{}]*\}/g, "");
    expect(outside).not.toMatch(/transition\s*:/);
    expect(css).toMatch(/@starting-style/);
  });

  it("does not touch the reading contract or live in global.css", () => {
    for (const frozen of ["--measure", "--measure-wide", "--prose-bleed", "--prose-body"]) {
      expect(css).not.toMatch(new RegExp(`(^|[;{\\s])${frozen}\\s*:`));
    }
    expect(globalCssRaw).not.toContain("progress-page");
    expect(globalCssRaw).not.toContain("pg-cell");
  });

  it("adds no dependency: no CDN, no icon library, inline SVG only", () => {
    // The one URL is the SVG namespace the glyph builder needs.
    expect(src).not.toMatch(/https?:\/\/(?!www\.w3\.org\/2000\/svg")/);
    expect(src.toLowerCase()).not.toMatch(/lucide|tailwindcss\.com|unpkg|jsdelivr/);
    for (const id of ["pg-i-arrow", "pg-i-down", "pg-i-up", "pg-i-list", "pg-i-cal", "pg-i-matrix"]) {
      expect(markup).toContain(`<symbol id="${id}"`);
    }
  });
});

// --- 2. honesty ------------------------------------------------------------

describe("the page claims nothing about the reader until the stores are read", () => {
  it("never uses the words an empty store cannot justify", () => {
    const lower = src.toLowerCase();
    expect(lower).not.toContain("not started");
    expect(lower).not.toContain("not visited");
    expect(lower).not.toContain("unread");
    expect(viewLib).toContain('none: "No record"');
    expect(scripts).toMatch(/LEVEL_LABEL/);
  });

  it("copies none of the prototype's invented figures", () => {
    const lower = src.toLowerCase();
    for (const fake of ["readiness", "velocity", "simulate", "vs last", "last week", "in progress", "needs review score"]) {
      expect(lower, `"${fake}" is not a figure this app can compute`).not.toContain(fake);
    }
    // One cell per topic in the heatmap, never a bucketed 24-cell approximation.
    expect(markup).toMatch(/<ol class="pg-heat" style=\{`--pg-cols: \$\{heatColumns\(d\.total\)\}`\}/);
    expect(markup).toMatch(/\{d\.topics\.map\(\(c\) => \(\s*<li\s+class="pg-heat__c"/);
    expect(src).not.toMatch(/\b24\b.*cell|CELLS\s*=/);
  });

  it("every KPI tile ships an em dash, not a zero", () => {
    expect(markup).toMatch(/<span data-pg-v=\{t\.id\}>—<\/span>/);
    for (const id of ["coverage", "mastered", "streak", "week", "accuracy"]) {
      expect(frontmatter, `tile ${id} is missing`).toContain(`id: "${id}"`);
    }
    expect(markup).not.toMatch(/stat-remaining|totalSubtopics : 0/);
  });

  it("per-domain figures, pills, study-aid counts, the tally and the queue ship em dashes", () => {
    expect(markup).toMatch(/<span data-pg-dom-mastered>—<\/span>/);
    expect(markup).toMatch(/<span data-pg-pill-v>—<\/span>/);
    expect(markup).toMatch(/<span class="pg-aid__n" data-pg-aid-n>—<\/span>/);
    expect(markup).toMatch(/data-pg-tally=\{key\}>—<\/span>/);
    expect(markup.match(/data-pg-q-n>—</g)).toHaveLength(2);
    expect(markup).toMatch(/<span data-pg-due-n>—<\/span>/);
    expect(markup).toMatch(/data-pg-weak-pct>—</);
    for (const c of ["mastered", "familiar", "attempted", "none", "accuracy", "last"]) {
      expect(markup).toContain(`data-c="${c}">—</td>`);
    }
  });

  it("a cell ships unknown: its number and title, no glyph, no status", () => {
    expect(markup).toMatch(/data-pg-slot\s+data-level="unknown"/);
    expect(markup).toMatch(/<span class="sr-only" data-pg-cell-label>\{c\.title\}<\/span>/);
    expect(hasRule(css, '.pg-cell__a[data-level="unknown"] .pg-g')).toBe(true);
    expect(ruleEnding(css, '.pg-cell__a[data-level="unknown"] .pg-g').body).toMatch(/display:\s*none/);
    expect(tagOf('class="pg-heat__c"')).toMatch(/data-level="unknown"/);
    expect(scripts).toMatch(/slot\.dataset\.level = level/);
    expect(scripts).toMatch(/li\.dataset\.level = level/);
    // The label is replaced WHOLE by the store-composed name.
    expect(scripts).toMatch(/label\.textContent = cellLabel\(t\.title, level, pct\)/);
  });

  it("the banner, the empty state, the queue, the bars, the hints and the CTAs ship hidden", () => {
    for (const id of ['id="pg-empty"', 'id="pg-next"', 'id="pg-review"', 'id="pg-due"', 'id="pg-missed"', 'id="pg-confirm"', 'id="pg-matrix"']) {
      expect(tagOf(id), id).toMatch(/\shidden(\s|$)/);
    }
    for (const attr of [
      "data-pg-bar ",
      "data-pg-gp-bar=",
      "data-pg-tile-bar=",
      "data-pg-more ",
      "data-pg-aid-empty",
      "data-pg-due-empty",
      "data-pg-due-cta",
      "data-pg-weak ",
      "data-pg-weak-empty",
      "data-pg-weak-perfect",
      "data-pg-weak-cta",
      "data-pg-recent-empty",
      "data-pg-listwrap",
      "data-pg-none",
      "data-pg-dr-empty",
    ]) {
      expect(tagOf(attr), attr).toMatch(/\shidden(\s|$)/);
    }
  });

  it("a real count the app knows may show; a figure with no basis stays an em dash", () => {
    // Counts are true at 0 once the store is read; accuracy and a never-started streak
    // have no basis; "due" has none until something was answered.
    expect(scripts).toMatch(/tile\(\s*"coverage",\s*String\(cov\.touched\)/);
    expect(scripts).toMatch(/tile\("mastered", String\(counts\.mastered\)/);
    expect(scripts).toMatch(/tile\(\s*"week",\s*String\(week\.questions\)/);
    expect(scripts).toMatch(/acc \? `\$\{acc\.pct\}%` : "—"/);
    expect(scripts).toMatch(/hasStreak \? String\(streak\) : "—"/);
    expect(scripts).toMatch(/answered \? String\(due\.total\) : "—"/);
    expect(scripts).toMatch(/accPct === null \? "—" : `\$\{accPct\}%`/);
  });

  it("names the four mastery levels and the three ratings in words", () => {
    for (const word of ["Mastered", "Familiar", "Attempted", "No record"]) {
      expect(frontmatter).toContain(`"${word}"`);
    }
    for (const word of ["Interview ready", "Shaky", "Needs review"]) {
      expect(frontmatter).toContain(`"${word}"`);
      expect(scripts).toContain(`"${word}"`);
    }
    for (const g of ["mastered", "familiar", "attempted", "none", "ready", "shaky", "review"]) {
      expect(markup).toContain(`id="pg-g-${g}"`);
    }
    expect(frontmatter).toContain("MASTERY_MIN_SEEN");
  });

  it("the weakest domain is relative: one at 100% is reported as no weak spot", () => {
    expect(scripts).toMatch(/const perfect = !!weakest && weakest\.pct >= 100;/);
    expect(markup).toContain("data-pg-weak-perfect");
  });
});

// --- 3. the `[hidden]` trap ------------------------------------------------

describe("`hidden` beats these display rules, or the attribute lies", () => {
  it("every attribute-hidden class has its companion rule", () => {
    for (const cls of [
      ".pg-sec",
      ".pg-empty",
      ".pg-q",
      ".pg-bar",
      ".pg-more",
      ".pg-aid__empty",
      ".pg-confirm",
      ".pg-tile__bar",
      ".pg-next",
      ".pg-cta",
      ".pg-fc__empty",
      ".pg-fc__cta",
      ".pg-weak",
      ".pg-matrix",
      ".pg-grid",
      ".pg-card",
      ".pg-tablewrap",
      ".pg-none",
      ".pg-dr-empty",
    ]) {
      expect(hasRule(css, `${cls}[hidden]`), `${cls}[hidden] is missing`).toBe(true);
    }
  });

  it("the script hides with the ATTRIBUTE, not a class", () => {
    expect(scripts).toMatch(/\.hidden\s*=/);
    expect(scripts).not.toMatch(/classList\.(add|remove|toggle)\("hidden"/);
    expect(markup).not.toMatch(/class="[^"]*\bhidden\b/);
  });
});

// --- 4. no keys --------------------------------------------------------------

describe("the page binds no key", () => {
  it("adds no keydown listener, prints no keycap, claims no shortcut", () => {
    expect(scripts).not.toMatch(/addEventListener\(\s*["']key(down|up|press)["']/);
    expect(scripts).not.toMatch(/\.key\s*[!=]==?\s*["'`][^"'`\\]["'`]/);
    expect(markup).not.toMatch(/<kbd\b/);
    expect(src).not.toContain("aria-keyshortcuts");
  });
});

// --- 5. the reads and the writes ----------------------------------------------

describe("the stores are read a fixed number of times, and written only where asked", () => {
  it("reads the answer store twice per pass, never per cell, and derives the rest", () => {
    expect((scripts.match(/computeMastery\(\)/g) ?? []).length).toBe(1);
    expect((scripts.match(/readAnswers\(\)/g) ?? []).length).toBe(1);
    // dueIds() was a third read; dueSummary() over the same map replaces it.
    expect(scripts).not.toMatch(/dueIds\(|missedCount\(|missedIds\(|dueCount\(/);
    expect((scripts.match(/dueSummary\(answers, now\)/g) ?? []).length).toBe(1);
  });

  it("takes every metric from @lib/insights and the view helpers from @lib/progress-view", () => {
    expect(scripts).toMatch(/from "@lib\/insights"/);
    for (const fn of [
      "catalogBreakdown(",
      "coverage(",
      "domainBreakdown(",
      "overallAccuracy(",
      "practisedWithin(answers, now, 7)",
      "recentActivity(",
      "relativeTime(",
      "topicActivity(",
      "upNext(",
      "weakestDomain(",
    ]) {
      expect(scripts, fn).toContain(fn);
    }
    expect(scripts).toMatch(/from "@lib\/progress-view"/);
    expect(scripts).toContain("viewDomains(rows, { track: ui.track, query: ui.query, sort: ui.sort })");
  });

  it("never bundles catalog.json: no @lib/catalog or @lib/channels in the client", () => {
    expect(scripts).not.toMatch(/@lib\/catalog|@lib\/channels|catalog\.json/);
    expect(scripts).toMatch(/import type \{ Catalog, CatalogDomain, CatalogGroup \} from "@lib\/types"/);
  });

  it("reads the study aids through their @lib/stores accessors", () => {
    expect(scripts).toMatch(/from "@lib\/stores"/);
    for (const fn of ["readConfidence", "readSaved", "readNote"]) {
      expect(scripts).toContain(`${fn}(s.key)`);
    }
    for (const store of ["confidence", "saved", "notes"]) {
      expect((scripts.match(new RegExp(`listTopics\\("${store}"\\)`, "g")) ?? []).length).toBe(1);
    }
    // …and only topics the catalog knows are listed (a stale key links nowhere).
    expect((scripts.match(/\.filter\(\(s\) => topics\.has\(s\.key\)\)/g) ?? []).length).toBe(3);
  });

  it("never parses a raw store: localStorage only as the Storage handed to @lib/backup", () => {
    // RE-BASELINED in v2 (backup and restore): `localStorage` appears exactly twice,
    // as the argument of collectBackup() and applyBackup(); still no raw parse.
    expect(scripts).not.toMatch(/JSON\.parse|storedTopics|localStorage\.(getItem|setItem|removeItem|clear)/);
    expect(scripts.match(/localStorage/g)).toHaveLength(2);
    expect(scripts).toContain("collectBackup(window.localStorage, now)");
    expect(scripts).toContain("applyBackup(backup, window.localStorage, mode)");
  });

  it("writes only through the resets, the confirmed restore and the view preference", () => {
    for (const w of [
      "setConfidence",
      "toggleSaved",
      "writeNote",
      "recordFlash",
      "writePrefs",
      "recordAnswers",
      "registerPractice",
      "claimStreakMilestone",
      "writeLastVisit",
      "localStorage.setItem",
      "localStorage.removeItem",
    ]) {
      expect(scripts, `${w} writes to a store`).not.toContain(w);
    }
    // The view preference is ip:ui:v1, through one helper.
    expect((scripts.match(/writeViewPrefs\(/g) ?? []).length).toBe(1);
    expect(viewLib).toMatch(/export const UI_KEY = "ip:ui:v1";/);
    // A restore happens only after an explicit Replace or Merge.
    expect((scripts.match(/applyBackup\(/g) ?? []).length).toBe(1);
    expect(scripts).toMatch(/if \(mode === "cancel" \|\| !backup\) \{[\s\S]*?\} else \{\s*try \{\s*const r = applyBackup/);
  });

  it("renders store text as text: never as HTML", () => {
    expect(scripts).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/i);
    expect(scripts).toMatch(/node\.textContent = text/);
  });
});

// --- 6. idempotent hydration ---------------------------------------------------

describe("hydration is idempotent across astro:page-load", () => {
  it("binds the window listeners once and each control once", () => {
    expect(scripts).toMatch(/if \(!w\.__ipProgressPage\) \{\s*w\.__ipProgressPage = true;/);
    expect((scripts.match(/addEventListener\("astro:page-load"/g) ?? []).length).toBe(1);
    expect(scripts).toMatch(/if \(!btn \|\| btn\.dataset\.bound\) return;\s*btn\.dataset\.bound = "1";/);
    expect(scripts).toMatch(/e\.key === null \|\| WATCHED\.has\(e\.key\)/);
    expect(scripts).toMatch(/if \(e\.persisted\) hydrateProgress\(\)/);
    // Every per-element bind is guarded by its own dataset flag.
    const binds = (scripts.match(/\.addEventListener\("(click|change|input|close)"/g) ?? []).length;
    const guards = (scripts.match(/\.dataset\.bound = "1";/g) ?? []).length;
    expect(binds).toBeGreaterThan(8);
    expect(guards).toBeGreaterThanOrEqual(9);
  });

  it("never derives state from the DOM: textContent is only ever written", () => {
    const uses = [...scripts.matchAll(/\.textContent\b\s*(=*)/g)];
    expect(uses.length).toBeGreaterThan(5);
    for (const m of uses) expect(m[1], "a script reads rendered text back").toBe("=");
    expect(scripts).not.toMatch(/\.innerText\b/);
    expect(scripts).not.toMatch(/getAttribute\("(title|aria-label|aria-expanded)"\)/);
    // Catalog facts come from build-time attributes, in catalog order.
    for (const attr of ["data-key=", "data-title=", "data-n=", "data-q=", "data-group=", "data-pg-dom=", "data-pg-dom-title=", "data-order="]) {
      expect(markup, `${attr} is the build-time source`).toContain(attr);
    }
    expect(scripts).toMatch(/cell\.dataset\.title/);
    expect(scripts).toMatch(/domEl\.dataset\.pgDomTitle/);
    expect(scripts).toMatch(/num\(a\.dataset\.order\) - num\(b\.dataset\.order\)/);
    // The matrix toggle's state is the script's, not read back from aria-expanded.
    expect(scripts).toMatch(/matrixOpen = !matrixOpen;/);
  });

  it("lists are replaced whole on every pass, and a repaint never moves an unmoved card", () => {
    expect((scripts.match(/replaceChildren\(/g) ?? []).length).toBeGreaterThanOrEqual(6);
    expect(scripts).not.toMatch(/\.appendChild\(li\)|list\.append\(/);
    expect(scripts).toMatch(/if \(lastOrder\.get\(box\) === key\) return;/);
  });
});

// --- 7. the routes --------------------------------------------------------------

describe("every route keeps its URL", () => {
  it("the review queue keeps the existing ?due=1 and ?review=1 practice routes", () => {
    expect(scripts).toMatch(/a\.href = `\/practice\/\$\{dom\}\?\$\{query\}`/);
    expect(scripts).toMatch(/"due=1"/);
    expect(scripts).toMatch(/"review=1"/);
    // The existing banner's cap and order: most first, six chips.
    expect(scripts).toMatch(/const CHIP_CAP = 6;/);
    expect(scripts).toMatch(/b\[1\] - a\[1\]/);
  });

  it("the Due today card links each topic's due round and the top domain's", () => {
    expect(scripts).toContain("focusRow(`/practice/${t.domain}/${t.slug}?due=1`");
    expect(scripts).toContain("cta.href = `/practice/${dom}?due=1`");
  });

  it("Up next opens the study page; the weakest card practises its topic or domain", () => {
    expect(scripts).toContain("cta.href = `/study/${u.domain}/${u.slug}`");
    expect(scripts).toContain("`/practice/${w.domain}/${w.topic.slug}` : `/practice/${w.domain}`");
  });

  it("matrix cells and drawer tiles open their topic; heads open their domain", () => {
    expect(markup).toContain("href={`/topic/${featured.slug}/${c.slug}`}");
    expect(scripts).toContain("a.href = `/topic/${t.domain}/${t.slug}`");
    expect(markup).toContain("href={`/domain/${d.slug}`}");
    expect(markup).toContain("href={`/domain/${featured.slug}`}");
  });

  it("the drawer's syllabus links Study and Practice per topic, and practises the scope", () => {
    expect(scripts).toContain("study.href = `/study/${t.domain}/${t.slug}`");
    expect(scripts).toContain("practise.href = `/practice/${t.domain}/${t.slug}`");
    expect(scripts).toContain("`/practice/${d.slug}?group=${encodeURIComponent(st.group)}` : `/practice/${d.slug}`");
  });

  it("ratings open the topic; saved sections and notes open the study page", () => {
    expect(scripts).toMatch(/aidRow\(t, `\/topic\/\$\{t\.domain\}\/\$\{t\.slug\}`/);
    expect((scripts.match(/aidRow\(t, `\/study\/\$\{t\.domain\}\/\$\{t\.slug\}`/g) ?? []).length).toBe(2);
  });

  it("the empty state routes to the catalog", () => {
    expect(markup).toMatch(/<a class="pg-cta" href="\/catalog">/);
  });

  it("numbers come from the domain's flattened sequence, not group position", () => {
    expect(frontmatter).toContain("getDomainSequence(d.slug)");
    expect(frontmatter).not.toMatch(/\.position\b/);
  });
});

// --- 8. the resets ----------------------------------------------------------------

describe("the resets keep their ids, confirmations and calls", () => {
  it("both buttons exist with their ids", () => {
    expect(markup).toMatch(/<button type="button" id="reset-progress"/);
    expect(markup).toMatch(/<button type="button" id="reset-activity"/);
  });

  it("each is behind its original confirmation and calls its original reset", () => {
    expect(scripts).toMatch(/if \(!confirm\(confirmMsg\)\) return;/);
    expect(scripts).toContain(
      '"Reset your saved answers, mastery, and quiz scores? Your streak is kept. This cannot be undone."',
    );
    expect(scripts).toContain(
      '"Reset your practice streak and milestones? Your mastery is kept. This cannot be undone."',
    );
    expect(scripts).toMatch(/resetProgress,\s*\);/);
    expect(scripts).toMatch(/resetActivity,\s*\);/);
    // …and the page repaints from the stores afterwards.
    expect(scripts).toMatch(/run\(\);\s*hydrateProgress\(\);/);
  });

  it("announces what was cleared in a live region", () => {
    expect(markup).toMatch(/role="status" aria-live="polite" data-pg-reset-status/);
  });
});

// --- 9. backup and restore ----------------------------------------------------------

describe("backup and restore go through @lib/backup, behind an explicit choice", () => {
  it("exports every ip:* key as a JSON Blob download named by backupFilename()", () => {
    expect(scripts).toMatch(/from "@lib\/backup"/);
    expect(scripts).toContain("new Blob([JSON.stringify(backup, null, 2)], { type: \"application/json\" })");
    expect(scripts).toContain("a.download = name;");
    expect(scripts).toContain("const name = backupFilename(now);");
    expect(scripts).toMatch(/URL\.revokeObjectURL\(url\)/);
    // An empty browser exports nothing rather than an empty file.
    expect(scripts).toMatch(/if \(keys === 0\) \{/);
  });

  it("imports through a real button and a hidden file input, then parseBackup()", () => {
    expect(markup).toMatch(/<button type="button" class="pg-btn" id="pg-export">/);
    expect(markup).toMatch(/<button type="button" class="pg-btn" id="pg-import" aria-controls="pg-confirm">/);
    expect(markup).toMatch(/<input type="file" id="pg-import-file" accept="\.json,application\/json" hidden \/>/);
    expect(scripts).toContain("const res = parseBackup(text);");
    expect(scripts).toMatch(/file\.size > MAX_IMPORT_BYTES/);
  });

  it("shows the key count and asks Replace / Merge / Cancel with a clear warning", () => {
    expect(scripts).toMatch(/holds \$\{plural\(res\.keys, "saved key"\)\}, exported \$\{when\}/);
    for (const mode of ["replace", "merge", "cancel"]) expect(markup).toContain(`data-pg-apply="${mode}"`);
    expect(markup).toContain("Neither can be undone.");
    expect(markup).toMatch(/<strong>Replace<\/strong> clears everything this site saved in this browser/);
    expect(markup).toMatch(/<strong>Merge<\/strong> writes the backup's saved keys over the same keys here/);
  });

  it("reports errors in a role=alert region and successes in a role=status one", () => {
    expect(markup).toMatch(/<p class="pg-io__err" role="alert" data-pg-io-error><\/p>/);
    expect(markup).toMatch(/<p class="pg-io__status" role="status" aria-live="polite" data-pg-io-status><\/p>/);
    expect(scripts).toMatch(/ioError\(root, `\$\{file\.name\}: \$\{res\.error\}`\)/);
    expect(scripts).toMatch(/ioError\(root, e instanceof Error \? e\.message : "Could not restore the backup\."\)/);
    // …and a restore repaints, re-reading the remembered view.
    expect(scripts).toMatch(/const p = readViewPrefs\(facts\.tracks\);[\s\S]*?hydrateProgress\(\);\s*\}/);
  });
});

// --- 10. the drawer and the view ----------------------------------------------------

describe("one native drawer, native controls, an honest toggle", () => {
  it("one shared modal <dialog>, labelled by its heading", () => {
    expect(markup.match(/<dialog\b/g)).toHaveLength(1);
    expect(markup).toMatch(/<dialog class="pg-drawer" id="pg-drawer" aria-labelledby="pg-drawer-h">/);
    expect(scripts).toMatch(/if \(!dlg\.open\) dlg\.showModal\(\);/);
  });

  it("Esc (native), the backdrop and the close button close it; focus returns to the opener", () => {
    expect(scripts).toMatch(/if \(e\.target === dlg\) dlg\.close\(\);/);
    expect(scripts).toMatch(/closest\("\[data-pg-dr-close\]"\)\) dlg\.close\(\);/);
    expect(scripts).toMatch(/if \(opener\?\.isConnected\) opener\.focus\(\);/);
    expect(markup).toMatch(/data-pg-dr-close aria-label="Close"/);
    // Every opener announces the dialog it opens.
    expect((markup.match(/data-pg-inspect=\{[^}]+\}[^>]*aria-haspopup="dialog"/g) ?? []).length).toBe(4);
  });

  it("filters the drawer by level with native radios", () => {
    expect(markup).toMatch(/<input class="pg-radio" type="radio" name="pg-dr-filter" value=\{key\}/);
    expect(scripts).toContain("filterByLevel(items, st.filter)");
    expect(frontmatter).toMatch(/\["all", "All"\],\s*\["mastered", "Mastered"\],\s*\["familiar", "Familiar"\],\s*\["attempted", "Attempted"\],\s*\["none", "No record"\]/);
  });

  it("track tabs and Grid/List are radio groups; sort is a select from SORT_OPTIONS", () => {
    expect(markup).toMatch(/<fieldset class="pg-tabs">\s*<legend class="sr-only">Track<\/legend>/);
    expect(markup).toMatch(/name="pg-track" value="all" checked/);
    expect(markup).toMatch(/name="pg-view" value="grid" checked/);
    expect(markup).toMatch(/name="pg-view" value="list"/);
    expect(markup).toMatch(/<select name="pg-sort" data-pg-sort/);
    expect(markup).toContain("{SORT_OPTIONS.map((o) => <option value={o.value}>{o.label}</option>)}");
    expect(markup).toMatch(/<input type="search" name="pg-q" data-pg-q/);
  });

  it("the matrix toggle is a button with aria-expanded and aria-controls", () => {
    expect(markup).toMatch(/<button type="button" class="pg-btn" data-pg-expand aria-expanded="false" aria-controls="pg-matrix">/);
    expect(scripts).toMatch(/expand\.setAttribute\("aria-expanded", String\(matrixOpen\)\)/);
  });

  it("the drawer slides in only without reduced motion, and locks the page behind it", () => {
    expect(hasRule(css, "html:has(.progress-page .pg-drawer[open])")).toBe(true);
    expect(css).toMatch(/@media \(prefers-reduced-motion: no-preference\) \{\s*\.progress-page \.pg-drawer\[open\] \{\s*transition: translate/);
  });
});

// --- 11. layout --------------------------------------------------------------------

describe("the Command layout", () => {
  it("uses the app shell: progress active, crumbs, layout app", () => {
    expect(markup).toMatch(/activeNav="progress"/);
    expect(markup).toMatch(/layout="app"/);
    expect(markup).toContain('crumbs={[{ label: "Progress" }]}');
    expect(markup).not.toMatch(/<main\b/);
  });

  it("has exactly one h1 and no skipped heading level", () => {
    const levels = [...markup.matchAll(/<h([1-6])\b/g)].map((m) => Number(m[1]));
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    expect(levels[0]).toBe(1);
    let prev = 1;
    for (const l of levels.slice(1)) {
      expect(l, `heading level jumped from h${prev} to h${l}`).toBeLessThanOrEqual(prev + 1);
      prev = l;
    }
  });

  it("every aria-labelledby names a real heading", () => {
    const ids = [...markup.matchAll(/aria-labelledby=(?:"([^"]+)"|\{`([^`]+)`\})/g)].map((m) => m[1] ?? m[2]);
    expect(ids.length).toBeGreaterThan(12);
    const esc = (s: string) => s.replace(/[$.*+?^{}()|[\]\\]/g, "\\$&");
    for (const id of ids) {
      expect(markup, `aria-labelledby="${id}" names no heading`).toMatch(
        new RegExp(`<h[1-6][^>]*id=(?:"${esc(id)}"|\\{\`${esc(id)}\`\\})`),
      );
    }
  });

  it("every target floors at 44px", () => {
    for (const tail of [
      ".pg-cell__a",
      ".pg-qchip",
      ".pg-ai__a",
      ".pg-danger",
      ".pg-more__s",
      ".pg-table__dom a",
      ".pg-btn",
      ".pg-tab",
      ".pg-seg__o",
      ".pg-chip-o",
      ".pg-inspect",
      ".pg-fr",
      ".pg-fc__cta",
      ".pg-mini",
      ".pg-gp",
      ".pg-search input",
      ".pg-sort select",
    ]) {
      expect(ruleEnding(css, tail).body, `${tail} is under 44px`).toMatch(/min-height:\s*44px/);
    }
    expect(ruleEnding(css, ".pg-iconbtn").body).toMatch(/width:\s*44px;[\s\S]*height:\s*44px/);
    expect(ruleEnding(css, ".pg-cta").body).toMatch(/min-height:\s*2\.75rem/);
    expect(ruleEnding(css, ".pg-cells").body).toMatch(/minmax\(2\.75rem, 1fr\)/);
  });

  it("nothing can widen the page at 320px", () => {
    // Measured in Chromium (v2): scrollWidth === clientWidth at 320–1440px, both views,
    // the matrix open and the drawer open.
    expect(ruleEnding(css, ".pg-tiles").body).toMatch(/repeat\(2, minmax\(0, 1fr\)\)/);
    for (const tail of [".pg-queues", ".pg-aids", ".pg-reset__grid"]) {
      expect(ruleEnding(css, tail).body, `${tail} needs a min(100%, …) floor`).toMatch(/minmax\(min\(100%, /);
    }
    for (const tail of [".pg-grid", ".pg-focus", ".pg-pills"]) {
      expect(ruleEnding(css, tail).body, `${tail} needs a minmax(0, 1fr) base`).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\)/);
    }
    // A fieldset's min-inline-size is min-content; eight tabs would widen the page.
    expect(ruleEnding(css, ".pg-chipset").body).toMatch(/min-inline-size:\s*0/);
    // The table scrolls inside its region, which contains its sr-only spans.
    const wrap = ruleEnding(css, ".pg-tablewrap");
    expect(wrap.body).toMatch(/position:\s*relative/);
    expect(wrap.body).toMatch(/overflow-x:\s*auto/);
    expect(markup).toMatch(/data-pg-listwrap role="region" aria-label="[^"]+" tabindex="0"/);
    expect(ruleEnding(css, ".pg-drawer").body).toMatch(/width:\s*min\(34rem, 100%\)/);
    expect(ruleEnding(css, ".pg-ai__a").body).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto/);
    expect(ruleEnding(css, ".pg-qchip__t").body).toMatch(/text-overflow:\s*ellipsis/);
    expect(ruleEnding(css, ".pg-wrap").body).toMatch(/min-width:\s*0/);
  });
});
