/**
 * Guards the /progress DASHBOARD (Direction C "Command", CONTRACT.md §15.15): the
 * failures that leave the page building, rendering and looking almost right.
 *
 *  1. DISCIPLINE. Every selector is page-scoped, no colour hex, every `var()` resolves,
 *     one orange, and no 3D in the page (the cells wear depth.css's shelf primitive).
 *  2. HONESTY. §13.2 forbids shipping state the app cannot compute. Before the stores are
 *     read (with JS off, forever) every figure is an em dash, every cell is `unknown`
 *     with an empty label, and the empty state, review queue, bars and hints ship hidden.
 *     After the read a topic with no answers says `No record`, never "not started".
 *  3. THE `[hidden]` TRAP. A (0,2,0) display rule beats the global `[hidden]` reset, so
 *     every attribute-hidden class needs a companion rule.
 *  4. NO KEYS (WCAG 2.1.4, §15.4).
 *  5. THE READS. The answer store is read a fixed number of times per pass (never per
 *     cell); the study-aid stores only through their `@lib/stores` accessors; and the
 *     page writes to no store except through the two resets.
 *  6. IDEMPOTENT HYDRATION. Whole-value writes, nothing read back from rendered text,
 *     listeners bound once per window and buttons once per element.
 *  7. THE ROUTES. The existing `?due=1` / `?review=1` CTAs, the cell and domain links,
 *     and the study-aid links keep their URLs.
 *  8. THE RESETS keep their ids, their confirmations and what they call.
 *  9. LAYOUT. The app shell, one h1, no skipped level, 44px targets, 320px containment.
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
      ...declaredIn(css), // --pg-mono
    ]);
    const referenced = new Set([...(css + markup).matchAll(/var\((--[a-z0-9-]+)/gi)].map((m) => m[1]));
    expect(referenced.size).toBeGreaterThan(15);
    for (const name of referenced) {
      expect(declared.has(name), `var(${name}) resolves to nothing`).toBe(true);
    }
  });

  it("one orange: no per-domain accent, and the gradient CTA carries --color-on-grad", () => {
    // The old page tinted each domain with --accent-blue/green/rose/teal.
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
    // The placement stays (spec D5): each cell list is a shelf, each cell a shelf row,
    // and the primitive that moves them is in depth.css.
    expect(markup).toMatch(/<ol class="pg-cells d3-shelf">/);
    expect(markup).toMatch(/class="pg-cell d3-shelf__row"/);
    expect(scripts).toMatch(/li\.style\.setProperty\("--d3-depth", String\(DEPTH\[level\]\)\)/);
    expect(depthCss).toMatch(/\.d3-shelf__row\s*\{/);
  });

  it("does not touch the reading contract or live in global.css", () => {
    for (const frozen of ["--measure", "--measure-wide", "--prose-bleed", "--prose-body"]) {
      expect(css).not.toMatch(new RegExp(`(^|[;{\\s])${frozen}\\s*:`));
    }
    expect(globalCssRaw).not.toContain("progress-page");
    expect(globalCssRaw).not.toContain("pg-cell");
  });
});

// --- 2. honesty ------------------------------------------------------------

describe("the page claims nothing about the reader until the stores are read", () => {
  it("never uses the words an empty store cannot justify", () => {
    const lower = src.toLowerCase();
    expect(lower).not.toContain("not started");
    expect(lower).not.toContain("not visited");
    expect(lower).not.toContain("unread");
    expect(scripts).toContain('none: "No record"');
  });

  it("every stat tile ships an em dash, not a zero", () => {
    expect(markup).toMatch(/<span data-pg-v=\{t\.id\}>—<\/span>/);
    for (const id of ["streak", "answered", "accuracy", "due", "mastered"]) {
      expect(frontmatter, `tile ${id} is missing`).toContain(`id: "${id}"`);
    }
    // The old page shipped `0` for three stats and the topic total as "Not started".
    expect(markup).not.toMatch(/stat-remaining|totalSubtopics : 0/);
  });

  it("per-domain figures, study-aid counts and the tally ship em dashes", () => {
    expect(markup).toMatch(/<span data-pg-dom-mastered>—<\/span>/);
    expect(markup).toMatch(/<span class="pg-aid__n" data-pg-aid-n>—<\/span>/);
    expect(markup).toMatch(/data-pg-tally=\{key\}>—<\/span>/);
    expect(markup.match(/data-pg-q-n>—</g)).toHaveLength(2);
  });

  it("a cell ships unknown: a number, no glyph, and an EMPTY status label", () => {
    expect(markup).toMatch(/data-pg-slot\s+data-level="unknown"/);
    expect(markup).toMatch(/<span class="sr-only" data-pg-cell-label><\/span>/);
    expect(hasRule(css, '.pg-cell__a[data-level="unknown"] .pg-g')).toBe(true);
    expect(ruleEnding(css, '.pg-cell__a[data-level="unknown"] .pg-g').body).toMatch(/display:\s*none/);
    expect(scripts).toMatch(/slot\.dataset\.level = level/);
  });

  it("the empty state, the review queue, its two cards, the bars and the hints ship hidden", () => {
    const tagOf = (needle: string) => {
      const at = markup.indexOf(needle);
      expect(at, `${needle} not found`).toBeGreaterThan(-1);
      return markup.slice(markup.lastIndexOf("<", at), markup.indexOf(">", at));
    };
    for (const id of ['id="pg-empty"', 'id="pg-review"', 'id="pg-due"', 'id="pg-missed"']) {
      expect(tagOf(id)).toMatch(/\shidden(\s|$)/);
    }
    expect(tagOf("data-pg-bar")).toMatch(/\shidden\s/);
    expect(tagOf("data-pg-more ")).toMatch(/\shidden$/);
    expect(tagOf("data-pg-aid-empty")).toMatch(/\shidden$/);
  });

  it("a real zero the app knows may show; a figure with no basis stays an em dash", () => {
    // Answered is a count (0 is true); accuracy and due have no basis with no answers;
    // a streak never recorded is not a 0-day streak.
    expect(scripts).toMatch(/tile\("answered", String\(answered\)/);
    expect(scripts).toMatch(/answered \? `\$\{Math\.round\(\(correct \/ answered\) \* 100\)\}%` : "—"/);
    expect(scripts).toMatch(/answered \? String\(due\.length\) : "—"/);
    expect(scripts).toMatch(/hasStreak \? String\(streak\) : "—"/);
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
});

// --- 3. the `[hidden]` trap ------------------------------------------------

describe("`hidden` beats these display rules, or the attribute lies", () => {
  it("every attribute-hidden class has its companion rule", () => {
    for (const cls of [".pg-sec", ".pg-empty", ".pg-q", ".pg-bar", ".pg-more", ".pg-aid__empty"]) {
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
    expect(markup).not.toMatch(/<kbd\b/);
    expect(src).not.toContain("aria-keyshortcuts");
  });
});

// --- 5. the reads -------------------------------------------------------------

describe("the stores are read a fixed number of times, and written only by the resets", () => {
  it("reads the answer store three times per pass, never per cell", () => {
    expect((scripts.match(/computeMastery\(\)/g) ?? []).length).toBe(1);
    expect((scripts.match(/readAnswers\(\)/g) ?? []).length).toBe(1);
    expect((scripts.match(/dueIds\(/g) ?? []).length).toBe(1);
    expect(scripts).not.toMatch(/missedCount\(|missedIds\(|dueCount\(/);
  });

  it("reads the study aids through their @lib/stores accessors", () => {
    expect(scripts).toMatch(/from "@lib\/stores"/);
    for (const fn of ["readConfidence", "readSaved", "readNote"]) {
      expect(scripts).toContain(`${fn}(s.key)`);
    }
    // RE-BASELINED in Task 3.4: stores.ts now exports `listTopics()`, so the page
    // enumerates each store through it and never parses a raw value itself (it
    // used to: one `localStorage.getItem` inside a page-local `storedTopics()`).
    expect(scripts).not.toMatch(/localStorage|JSON\.parse|storedTopics/);
    for (const store of ["confidence", "saved", "notes"]) {
      expect((scripts.match(new RegExp(`listTopics\\("${store}"\\)`, "g")) ?? []).length).toBe(1);
    }
    // …and only topics the catalog knows are listed (a stale key links nowhere).
    expect((scripts.match(/\.filter\(\(s\) => topics\.has\(s\.key\)\)/g) ?? []).length).toBe(3);
  });

  it("writes nothing: no store setter, no retrieval write, no raw setItem", () => {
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
  });

  it("renders store text as text: never as HTML", () => {
    expect(scripts).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/i);
    expect(scripts).toMatch(/node\.textContent = text/);
  });
});

// --- 6. idempotent hydration ---------------------------------------------------

describe("hydration is idempotent across astro:page-load", () => {
  it("binds the window listeners once and each reset button once", () => {
    expect(scripts).toMatch(/if \(!w\.__ipProgressPage\) \{\s*w\.__ipProgressPage = true;/);
    expect((scripts.match(/addEventListener\("astro:page-load"/g) ?? []).length).toBe(1);
    expect(scripts).toMatch(/if \(!btn \|\| btn\.dataset\.bound\) return;\s*btn\.dataset\.bound = "1";/);
    expect(scripts).toMatch(/e\.key === null \|\| WATCHED\.has\(e\.key\)/);
    expect(scripts).toMatch(/if \(e\.persisted\) hydrateProgress\(\)/);
  });

  it("never derives state from the DOM: textContent is only ever written", () => {
    const uses = [...scripts.matchAll(/\.textContent\b\s*(=*)/g)];
    expect(uses.length).toBeGreaterThan(6);
    for (const m of uses) expect(m[1], "a script reads rendered text back").toBe("=");
    expect(scripts).not.toMatch(/\.innerText\b/);
    expect(scripts).not.toMatch(/getAttribute\("(title|aria-label)"\)/);
    // Catalog facts come from build-time attributes.
    for (const attr of ["data-key=", "data-title=", "data-n=", "data-pg-dom=", "data-pg-dom-title="]) {
      expect(markup, `${attr} is the build-time source`).toContain(attr);
    }
    expect(scripts).toMatch(/li\.dataset\.title/);
    expect(scripts).toMatch(/sec\.dataset\.pgDomTitle/);
  });

  it("lists are replaced whole on every pass", () => {
    expect((scripts.match(/replaceChildren\(/g) ?? []).length).toBeGreaterThanOrEqual(3);
    expect(scripts).not.toMatch(/\.appendChild\(li\)|list\.append\(/);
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

  it("each cell opens its topic and each domain head opens its domain", () => {
    expect(markup).toContain("href={`/topic/${d.slug}/${c.slug}`}");
    expect(markup).toContain("href={`/domain/${d.slug}`}");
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

// --- 9. layout --------------------------------------------------------------------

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
    expect(ids.length).toBeGreaterThan(6);
    const esc = (s: string) => s.replace(/[$.*+?^{}()|[\]\\]/g, "\\$&");
    for (const id of ids) {
      expect(markup, `aria-labelledby="${id}" names no heading`).toMatch(
        new RegExp(`<h[1-6][^>]*id=(?:"${esc(id)}"|\\{\`${esc(id)}\`\\})`),
      );
    }
  });

  it("every target floors at 44px", () => {
    for (const tail of [".pg-cell__a", ".pg-qchip", ".pg-ai__a", ".pg-danger", ".pg-more__s", ".pg-dom__t a"]) {
      expect(ruleEnding(css, tail).body, `${tail} is under 44px`).toMatch(/min-height:\s*44px/);
    }
    expect(ruleEnding(css, ".pg-cta").body).toMatch(/min-height:\s*2\.75rem/);
    expect(ruleEnding(css, ".pg-cells").body).toMatch(/minmax\(2\.75rem, 1fr\)/);
  });

  it("nothing can widen the page at 320px", () => {
    // Measured in Chromium (Task 3.3): scrollWidth === clientWidth at 320–1440px.
    expect(ruleEnding(css, ".pg-tiles").body).toMatch(/repeat\(2, minmax\(0, 1fr\)\)/);
    for (const tail of [".pg-queues", ".pg-aids", ".pg-doms", ".pg-reset__grid"]) {
      expect(ruleEnding(css, tail).body, `${tail} needs a min(100%, …) floor`).toMatch(/minmax\(min\(100%, /);
    }
    expect(ruleEnding(css, ".pg-ai__a").body).toMatch(/grid-template-columns:\s*minmax\(0, 1fr\) auto/);
    expect(ruleEnding(css, ".pg-qchip__t").body).toMatch(/text-overflow:\s*ellipsis/);
    expect(ruleEnding(css, ".pg-wrap").body).toMatch(/min-width:\s*0/);
  });
});
