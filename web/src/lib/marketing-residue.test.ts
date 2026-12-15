/**
 * NO INSTRUMENT RESIDUE — the guard that replaced the marketing pages' `.ins` tests.
 *
 * Phase 3 of the Command redesign rebuilt `/` (§15.13), `/catalog` (§15.14) and
 * `/progress` (§15.15) on Direction C, and Task 3.4 deleted what was left of the
 * instrument system (CONTRACT.md §12, now marked fully superseded): the `.ins`
 * wrapper and its `.ins-*` classes, every `--ins-*` token, the per-track colour
 * (`TRACKS[].token`, whose Design entry was `var(--ins-brand)`), and the depth.css
 * rule that kept a `.card`'s hover lift off the old `DomainCard` tilt. This file is
 * the one place that proves it stays gone. It mirrors `atlas-css.test.ts`, the
 * Phase 2 guard for the `.atl` foundation.
 *
 *  1. THE INSTRUMENT SYSTEM STAYS GONE. No `--ins-*` token, no `.ins` selector, no
 *     element wearing `ins` or an `ins-*` class, and no `ins-` name of any kind,
 *     anywhere in the live source (`src/` and `plugins/`, comment-stripped; the
 *     generated sync output and the tests are excluded: tests name the residue to
 *     prove it absent, and comments may record it as history). `@lib/channels`
 *     carries no colour.
 *
 *  2. THE INVARIANTS THAT OUTLIVED IT, which no single page test owns:
 *     - the `check:marketing` location rule, run here on the same pattern and the
 *       same files as the npm script, so `npm test` fails on it too (the script and
 *       §12's Guard paragraph are pinned by `contract.test.ts`);
 *     - the landing page's §14 placements, as §15.13 records them;
 *     - the `.d3-flip` reduced-motion fix of Task 3.1 (§14, §15.13): the back
 *       face's pre-turn lives inside the motion gate, so a reduced-motion flip is an
 *       instant face swap that paints the back, never a blank card.
 *
 * Converted into this file (old -> new):
 *  - card-css.test.ts "catalog.astro / DomainCard.astro: reads no --ins-* token and
 *    wears no .ins class" (two per-file tests) -> the tree-wide checks in group 1;
 *  - channels.test.ts "uses only CSS custom-property tokens, never a hex literal"
 *    -> channels.test.ts "carries no colour", plus "@lib/channels names no CSS
 *    value" below.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";
import { TRACKS } from "./channels";

const WEB = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(WEB, rel), "utf8");
const pkg = JSON.parse(read("package.json"));

/**
 * Block comments (CSS, TS, and the JSX kind inside braces), HTML comments and `//`
 * line comments. The `//` pass skips `://` and quoted `//`, so a URL survives.
 */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** Sync output: gitignored, regenerated from `topics/`, never edited by hand. */
const GENERATED = ["src/content/concepts", "src/data"];
const SCANNED_EXT = /\.(astro|ts|tsx|mjs|js|css)$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const abs = join(dir, name);
    const rel = relative(WEB, abs).split(sep).join("/");
    if (GENERATED.some((g) => rel === g || rel.startsWith(`${g}/`))) continue;
    if (statSync(abs).isDirectory()) walk(abs, out);
    else if (SCANNED_EXT.test(name) && !/\.test\.tsx?$/.test(name)) out.push(rel);
  }
  return out;
}

/** Every live source file, comment-stripped. */
const live: Record<string, string> = Object.fromEntries(
  [...walk(join(WEB, "src")), ...walk(join(WEB, "plugins"))].map((rel) => [
    rel,
    stripComments(read(rel)),
  ]),
);

// --- 1. the instrument system stays gone -----------------------------------

describe("no instrument residue in the live source (§12 fully superseded)", () => {
  it("scans the real tree, not an empty one", () => {
    const files = Object.keys(live);
    expect(files.length).toBeGreaterThan(50);
    for (const must of [
      "src/pages/index.astro",
      "src/pages/catalog.astro",
      "src/pages/progress.astro",
      "src/components/DomainCard.astro",
      "src/layouts/BaseLayout.astro",
      "src/lib/channels.ts",
      "src/styles/depth.css",
      "src/styles/global.css",
    ]) {
      expect(files, `${must} is not scanned`).toContain(must);
    }
    expect(files.some((f) => f.startsWith("src/content/concepts/"))).toBe(false);
    expect(files.some((f) => /\.test\.tsx?$/.test(f))).toBe(false);
  });

  it("no `--ins-*` token is declared or read anywhere", () => {
    for (const [file, code] of Object.entries(live)) {
      expect(code, `${file} declares or reads an --ins-* token`).not.toMatch(/--ins-/);
    }
  });

  it("no `.ins` selector survives, bare or prefixed (`.ins`, `.ins-*`, `html:has(.ins…)`)", () => {
    // `(?!\w)`: `.ins` and `.ins-catalog`, never `.inset` or `.insert`.
    for (const [file, code] of Object.entries(live)) {
      expect(code, `${file} keys a rule or a query on .ins`).not.toMatch(/\.ins(?!\w)/);
    }
  });

  it("no element wears the `ins` class or an `ins-*` class, in markup or by script", () => {
    const attr = /\bclass(?:Name|:list)?\s*=\s*(\{[^}]*\}|"[^"]*"|'[^']*')/g;
    const token = /(^|[\s"'`{[,])ins(?:-[\w-]+)?(?=[\s"'`}\],]|$)/;
    for (const [file, code] of Object.entries(live)) {
      for (const m of code.matchAll(attr)) {
        expect(token.test(m[1]), `${file} renders class ${m[1]}`).toBe(false);
      }
      expect(code, `${file} adds an ins class by script`).not.toMatch(
        /classList\.\w+\([^)]*["'`]ins(?:-[\w-]+)?["'`]/,
      );
    }
  });

  it("no `ins-` name of any kind is left (class, id, keyframe or timeline)", () => {
    // The instrument's names: `ins-h1`, `ins-trackhead`, the `ins-bar` meters and
    // their `--ins-track` timeline, `ins-in`, `ins-wide`. None may return quietly.
    const found = new Set<string>();
    for (const code of Object.values(live)) {
      for (const m of code.matchAll(/(?<![\w-])ins-[a-z][\w-]*/g)) found.add(m[0]);
    }
    expect([...found].sort()).toEqual([]);
  });

  it("@lib/channels names no CSS value, and no track carries a colour", () => {
    expect(live["src/lib/channels.ts"]).not.toMatch(/var\(--|--ins-|--accent-|\btoken\b/);
    for (const t of TRACKS) expect(t, `${t.key} still has a token`).not.toHaveProperty("token");
  });
});

// --- 2. the invariants that outlived the instrument ------------------------

describe("the marketing location rule (§12 Guard, §14) still holds", () => {
  const script: string = pkg.scripts["check:marketing"];
  /** The grep half of `check:marketing`: its ERE pattern and the files it reads. */
  const grep = script.match(/grep -nE '([^']+)' ([^&|;]+)$/);

  it("check:marketing still has its grep half, over both marketing pages", () => {
    expect(grep, "check:marketing lost its grep half").toBeTruthy();
    const files = grep![2].trim().split(/\s+/);
    expect(files).toEqual(["src/pages/index.astro", "src/pages/catalog.astro"]);
  });

  it("the grep half is clean: no 3D transform token in either page, comments included", () => {
    // The script greps the RAW file, so a comment that names a token fails it too.
    const banned = new RegExp(grep![1]);
    for (const file of grep![2].trim().split(/\s+/)) {
      const lines = read(file).split("\n");
      const hits = lines
        .map((l, i) => (banned.test(l) ? `${file}:${i + 1}: ${l.trim()}` : ""))
        .filter(Boolean);
      expect(hits, `${file} breaks check:marketing`).toEqual([]);
    }
  });

  it("the landing wears the §14 placements §15.13 records", () => {
    const index = live["src/pages/index.astro"];
    // .d3-stack: the palette showcase as the front card, plus exactly three sheets.
    expect(index).toMatch(/class="lp-stack d3-stack"/);
    expect(index).toMatch(/class="lp-pal d3-stack__card" style="--i: 0"/);
    expect(index.match(/class="lp-sheet lp-sheet--\d d3-stack__card"/g)).toHaveLength(3);
    // .d3-tilt: the library's domain panels (the hero no longer tilts).
    expect(index).toMatch(/class="lp-domains d3-scene"/);
    expect(index).toMatch(/class="lp-dom d3-tilt"/);
    expect(index.match(/d3-tilt/g)).toHaveLength(1);
    // .d3-lift: the tool tiles.
    expect(index).toMatch(/class="lp-tools d3-scene"/);
    expect(index.match(/class="lp-tool d3-lift"/g)?.length).toBeGreaterThanOrEqual(2);
    // .d3-flip: the demo question's option cards.
    expect(index).toMatch(/class="lp-optcard d3-flip"/);
  });
});

describe("the .d3-flip primitive: an instant swap that paints the back under reduced motion", () => {
  const depth = live["src/styles/depth.css"];
  /** depth.css with every `@media (prefers-reduced-motion: no-preference…)` block removed. */
  function outsideMotionGate(css: string): string {
    let out = "";
    let i = 0;
    for (;;) {
      const at = css.indexOf("@media (prefers-reduced-motion: no-preference", i);
      if (at === -1) return out + css.slice(i);
      out += css.slice(i, at);
      let depthLevel = 0;
      let j = css.indexOf("{", at);
      for (; j < css.length; j++) {
        if (css[j] === "{") depthLevel++;
        else if (css[j] === "}" && --depthLevel === 0) break;
      }
      i = j + 1;
    }
  }
  const resting = outsideMotionGate(depth);

  it("the back face's pre-turn lives only inside the motion gate", () => {
    // Outside the gate the inner card never turns, so a pre-turned back faces away
    // and `backface-visibility: hidden` hides it: the flipped card paints blank.
    const turnsBack = [...resting.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter(
      (m) => /d3-flip__back/.test(m[1]) && /(?:^|[;\s])transform\s*:/.test(m[2]),
    );
    expect(
      turnsBack.map((m) => m[1].trim()),
      "a resting rule pre-turns the back face",
    ).toEqual([]);
    expect(resting).toContain(".d3-flip__face {");
    const gated = depth.slice(depth.indexOf(".d3-flip__face {"));
    // Re-baselined (reader settings plan, Task A2): every gated selector now opens
    // with the specificity-neutral reduce-motion guard, so the Reader setting and
    // the OS preference both fall back to this same resting state.
    const guard = String.raw`:where\(:root:not\(\[data-motion="reduced"\]\)\) `;
    expect(gated).toMatch(
      new RegExp(
        String.raw`@media \(prefers-reduced-motion: no-preference\) \{\s*` +
          guard +
          String.raw`\.d3-flip__back \{\s*transform: rotateY\(180deg\);`,
      ),
    );
    expect(gated).toMatch(
      new RegExp(
        String.raw`@media \(prefers-reduced-motion: no-preference\) \{\s*` +
          guard +
          String.raw`\.d3-flip--x \.d3-flip__back \{\s*transform: rotateX\(180deg\);`,
      ),
    );
  });

  it("the resting state swaps faces by visibility, and the gate turns both back on", () => {
    expect(resting).toMatch(/\.d3-flip\[data-flipped="1"\] \.d3-flip__front \{\s*visibility: hidden;/);
    expect(resting).toMatch(/\.d3-flip:not\(\[data-flipped="1"\]\) \.d3-flip__back \{\s*visibility: hidden;/);
    // Re-baselined (reader settings plan, Task A2): both selectors carry the
    // reduce-motion guard.
    expect(depth).toMatch(
      /:where\(:root:not\(\[data-motion="reduced"\]\)\) \.d3-flip\[data-flipped="1"\] \.d3-flip__front,\s*:where\(:root:not\(\[data-motion="reduced"\]\)\) \.d3-flip:not\(\[data-flipped="1"\]\) \.d3-flip__back \{\s*visibility: visible;/,
    );
    // The inner card turns only under no-preference.
    expect(resting).not.toMatch(/\.d3-flip\S*\[data-flipped="1"\] \.d3-flip__inner \{[^}]*transform/);
  });
});
