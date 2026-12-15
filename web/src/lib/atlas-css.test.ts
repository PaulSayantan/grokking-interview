/**
 * NO ATLAS RESIDUE — the guard that replaced the `.atl` foundation's own tests.
 *
 * Phase 2 of the Command redesign (Task 2.3, CONTRACT.md §15.5) deleted the
 * `.atl` ("atlas") foundation: `AtlasFoundation.astro`, every `--atl-*` token and
 * `@lib/atlas`'s channel-colour helpers. §13 is kept in CONTRACT.md as history and
 * marked superseded. This file used to prove the foundation's own invariants
 * (inertness, its type ladder, computed contrast on its four planes, its 44px
 * primitives, the 46px locator). Those facts are gone with the code they described,
 * so this file now proves two things instead:
 *
 *  1. THE FOUNDATION STAYS GONE. No `.atl` class, no `--atl-*` token and no
 *     AtlasFoundation import anywhere in the live source (`src/` and `plugins/`,
 *     comment-stripped, generated sync output and tests excluded: tests name the
 *     residue to prove it is absent, and comments may record it as history).
 *     ONE `atl-` name family survives on purpose: the numbered plate
 *     (`atl-plate`, `__cap`, `__no`, `__kind`). It is the class
 *     `plugins/rehype-plates.mjs` emits from the frozen markdown pipeline (§1), not
 *     part of the foundation, and the study page and depth.css key on it. The
 *     allowlist below names it, so no other `atl-` name can come back quietly.
 *     `@lib/atlas` keeps its file name (renaming it would churn three page imports)
 *     and exports only the two route helpers.
 *
 *  2. THE CROSS-SURFACE INVARIANTS the foundation's tests used to carry, re-asserted
 *     on the Command markup where no single surface test covers them:
 *     - the WCAG 2.1.4 keyboard rule over every learning-surface source (GRAFT 3's
 *       withdrawal, §13.1): no `<kbd>`, no ROUTES map, no key listener, no
 *       single-character key compare, no `aria-keyshortcuts`;
 *     - the §14 location rule: the learning surfaces declare no 3D of their own, and
 *       every depth hook they wear has its recipe in depth.css, keyed on a CURRENT
 *       page class;
 *     - honesty (§13.2, spec §5): /study and /topic speak one section-status
 *       vocabulary, and no learning surface says "not visited";
 *     - the reading contract stays global.css's: no learning surface re-declares
 *       `--measure`, `--measure-wide`, `--prose-bleed` or `--prose-body`;
 *     - GRAFT 2's plate bleed: the study page's own figure rule is gated at >=1024px
 *       like the frozen one, and the plated block fills its figure.
 *
 * The reading-contract numbers (66ch / 80ch / 4rem, the 18px body, the 1.7 and 1.68
 * leading, the 1.35em gap, the two-selector bleed list) are NOT restated here: they
 * are pinned by `study-css.test.ts` (frozen), `study-surface.test.ts` and
 * `contract.test.ts`, and a third copy would only be a third place to forget.
 */
import { describe, it, expect } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join, relative, sep } from "node:path";
import * as atlas from "./atlas";

const WEB = fileURLToPath(new URL("../../", import.meta.url));
const read = (rel: string) => readFileSync(join(WEB, rel), "utf8");

/**
 * Block comments (CSS, TS, and the JSX kind inside braces), HTML comments and `//`
 * line comments.
 * The `//` pass skips `://` and quoted `//`, so a URL in a string survives.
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

/** The plate family: emitted by rehype-plates.mjs, styled by the study page. */
const PLATE_NAMES = ["atl-plate", "atl-plate__cap", "atl-plate__kind", "atl-plate__no"];

// --- 1. the foundation stays gone -----------------------------------------

describe("no atlas residue in the live source", () => {
  it("scans the real tree, not an empty one", () => {
    const files = Object.keys(live);
    expect(files.length).toBeGreaterThan(50);
    for (const must of [
      "src/styles/depth.css",
      "src/styles/global.css",
      "src/pages/study/[domain]/[slug].astro",
      "src/pages/topic/[domain]/[slug].astro",
      "src/pages/domain/[domain].astro",
      "src/components/SubtopicCard.astro",
      "src/lib/atlas.ts",
      "plugins/rehype-plates.mjs",
    ]) {
      expect(files, `${must} is not scanned`).toContain(must);
    }
    expect(files.some((f) => f.startsWith("src/content/concepts/"))).toBe(false);
    expect(files.some((f) => f.endsWith(".test.ts"))).toBe(false);
  });

  it("AtlasFoundation.astro is deleted, and nothing imports or renders it", () => {
    expect(existsSync(join(WEB, "src/components/AtlasFoundation.astro"))).toBe(false);
    for (const [file, code] of Object.entries(live)) {
      expect(code, `${file} still names AtlasFoundation outside a comment`).not.toContain(
        "AtlasFoundation",
      );
    }
  });

  it("no `--atl-*` token is declared or read anywhere", () => {
    for (const [file, code] of Object.entries(live)) {
      expect(code, `${file} declares or reads an --atl-* token`).not.toMatch(/--atl-/);
    }
  });

  it("no `.atl` selector survives (the plate family is a different class)", () => {
    // `(?![\w-])`: `.atl` itself, never `.atl-plate` or `@lib/atlas`.
    for (const [file, code] of Object.entries(live)) {
      expect(code, `${file} keys a rule or a query on .atl`).not.toMatch(/\.atl(?![\w-])/);
    }
  });

  it("no element wears the `atl` class, in markup or by script", () => {
    const attr = /\bclass(?:Name|:list)?\s*=\s*(\{[^}]*\}|"[^"]*"|'[^']*')/g;
    const token = /(^|[\s"'`{[,])atl(?=[\s"'`}\],]|$)/;
    for (const [file, code] of Object.entries(live)) {
      for (const m of code.matchAll(attr)) {
        expect(token.test(m[1]), `${file} renders class ${m[1]}`).toBe(false);
      }
      expect(code, `${file} adds the atl class by script`).not.toMatch(
        /classList\.\w+\([^)]*["'`]atl["'`]/,
      );
    }
  });

  it("the only `atl-` names left are the four plate classes", () => {
    const found = new Set<string>();
    for (const code of Object.values(live)) {
      for (const m of code.matchAll(/(?<![\w-])atl-[\w-]*/g)) found.add(m[0]);
    }
    expect([...found].sort()).toEqual(PLATE_NAMES);
  });

  it("the plate family is still emitted by the pipeline and styled by the study page", () => {
    // If the plugin is ever renamed off `atl-plate`, the allowlist above must move
    // with it, together with the study page's figure rules and depth.css's recipe.
    const plugin = live["plugins/rehype-plates.mjs"];
    for (const name of PLATE_NAMES) {
      expect(plugin, `rehype-plates no longer emits ${name}`).toContain(`"${name}"`);
    }
    const study = live["src/pages/study/[domain]/[slug].astro"];
    expect(study).toContain(".study-page .study-prose > figure.atl-plate");
    expect(study).toContain(".study-page .atl-plate__cap");
    expect(study).toContain(".study-page .atl-plate__no");
  });
});

describe("@lib/atlas is route arithmetic only", () => {
  it("exports exactly the two route helpers (the channel helpers are deleted)", () => {
    expect(Object.keys(atlas).sort()).toEqual(["atlasNextDomain", "atlasTrackPosition"]);
  });

  it("names no CSS token, so it cannot drift back into styling a page", () => {
    expect(live["src/lib/atlas.ts"]).not.toMatch(/var\(--|--atl-|--ins-/);
  });
});

// --- 2. cross-surface invariants, on the Command markup --------------------

/**
 * Every source a learning surface (/study, /topic, /domain) renders or runs. Read
 * comment-stripped: their comments name the very strings proved absent here.
 */
const surfaces: Record<string, string> = Object.fromEntries(
  [
    "src/pages/study/[domain]/[slug].astro",
    "src/pages/topic/[domain]/[slug].astro",
    "src/pages/domain/[domain].astro",
    "src/components/SubtopicCard.astro",
    "src/components/RoutePanel.astro",
    "src/components/OutlineRail.astro",
    "src/components/SurfaceSwitch.astro",
    "src/scripts/study-shell.ts",
  ].map((rel) => [rel, live[rel]]),
);

/** A file's `<style>` bodies, concatenated (empty for a script). */
function styleOf(code: string): string {
  return [...code.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join("\n");
}

/**
 * GRAFT 3 shipped `R` / `P` / `D` as bare-letter accelerators on all three atlas
 * surfaces and was WITHDRAWN (§13.1): a document-level `keydown` that calls
 * `a.click()` navigates away, and WCAG 2.1.4 Character Key Shortcuts (Level A)
 * demands an off switch, a remap or focus-scoping. These are absence checks across
 * every learning-surface source, so the feature cannot creep back through a
 * component no single surface test reads.
 */
describe("WCAG 2.1.4 — no single-character accelerator on any learning surface", () => {
  it("reads every surface source", () => {
    for (const [file, code] of Object.entries(surfaces)) {
      expect(code, `${file} was not read`).toBeTruthy();
    }
  });

  it("prints no <kbd> keycap and claims no aria-keyshortcuts", () => {
    for (const [file, code] of Object.entries(surfaces)) {
      expect(code, `${file} prints a keycap`).not.toMatch(/<kbd\b/);
      expect(code, `${file} claims a keyboard shortcut`).not.toMatch(
        /aria-keyshortcuts|ariaKeyShortcuts/,
      );
    }
  });

  it("declares no ROUTES map and no route-key handler", () => {
    for (const [file, code] of Object.entries(surfaces)) {
      expect(code, `${file} re-declared ROUTES`).not.toMatch(/\bROUTES\b/);
      expect(code, `${file} re-added the handler`).not.toMatch(
        /\bonRouteKey\b|\bannounceRouteKeys\b|\binEditable\b/,
      );
      expect(code, `${file} re-added the once-only key guard`).not.toMatch(/__atl\w*Keys/);
    }
  });

  it("binds no key listener and compares no key to a single character", () => {
    for (const [file, code] of Object.entries(surfaces)) {
      expect(code, `${file} binds a key listener`).not.toMatch(
        /addEventListener\(\s*["'`]key(down|up|press)["'`]|\bonkey(down|up|press)\b|\bonKey(Down|Up|Press)\b/,
      );
      // `e.key` is legitimate here only as a StorageEvent's key (a localStorage
      // key constant, or null). A one-character literal is a key press.
      expect(code, `${file} compares a key to one character`).not.toMatch(
        /\.key\s*[!=]==?\s*["'`][^"'`\\]["'`]/,
      );
      expect(code, `${file} switches on a key`).not.toMatch(/\bswitch\s*\(\s*\w+\.key\b/);
      expect(code, `${file} reads a key code`).not.toMatch(/\bKeyboardEvent\b|\.keyCode\b/);
    }
  });
});

describe("§14 location rule — 3D lives in depth.css, keyed on current page classes", () => {
  const depth = live["src/styles/depth.css"];

  it("no learning surface declares a 3D transform of its own", () => {
    for (const [file, code] of Object.entries(surfaces)) {
      const css = styleOf(code);
      for (const banned of ["rotate", "perspective(", "translateZ", "matrix3d", "preserve-3d"]) {
        expect(css, `${file}: ${banned} belongs in depth.css`).not.toContain(banned);
      }
    }
  });

  it("every depth hook a learning page wears has its recipe in depth.css", () => {
    const study = surfaces["src/pages/study/[domain]/[slug].astro"];
    const domain = surfaces["src/pages/domain/[domain].astro"];
    const row = surfaces["src/components/SubtopicCard.astro"];
    // /study: plates, callouts and the onward card. The page wears the scope and
    // the onward class; the pipeline emits the plates and callouts inside `.prose`.
    expect(study).toMatch(/class="study-page"/);
    expect(study).toMatch(/class="sp-onward"/);
    for (const sel of [
      ".study-page .prose > figure.atl-plate",
      ".study-page .prose blockquote.callout",
      ".study-page .sp-onward",
    ]) {
      expect(depth, `${sel} lost its depth recipe`).toContain(sel);
    }
    // /domain: the topic rows are the depth-as-progress shelf.
    expect(domain).toMatch(/class="dm-rows d3-shelf"/);
    expect(row).toMatch(/class="dm-row d3-shelf__row"/);
    expect(depth).toMatch(/\.d3-shelf__row\s*\{[^}]*translateZ\(calc\(var\(--d3-depth\)/);
  });

  it("the study recipes are keyed on `.study-page`, the page's current scope", () => {
    const recipes =
      depth.match(/[^{}]*(figure\.atl-plate|blockquote\.callout|sp-onward)[^{}]*\{/g) ?? [];
    expect(recipes.length).toBeGreaterThanOrEqual(6);
    for (const r of recipes) {
      for (const part of r.replace("{", "").split(",")) {
        // Re-baselined (reader settings plan, Task A2): a motion-gated recipe now
        // starts with depth.css's specificity-neutral reduce-motion guard, then the
        // page scope.
        expect(part.trim(), "a study recipe lost its page scope").toMatch(
          /^(:where\(:root:not\(\[data-motion="reduced"\]\)\) )?\.study-page /,
        );
      }
    }
  });
});

describe("honesty — one vocabulary across the learning surfaces (§13.2, spec §5)", () => {
  /** A `const STATUS_LABEL … = { key: "Word", … }` map, as sorted `key=Word` pairs. */
  function statusMap(code: string, file: string): string[] {
    const m = code.match(/STATUS_LABEL[^=]*=\s*\{([\s\S]*?)\}/);
    expect(m, `${file} has no STATUS_LABEL map`).toBeTruthy();
    return [...m![1].matchAll(/(\w+):\s*"([^"]+)"/g)].map((p) => `${p[1]}=${p[2]}`).sort();
  }

  it("/study and /topic map the same five section states to the same five words", () => {
    const study = statusMap(surfaces["src/scripts/study-shell.ts"], "study-shell.ts");
    const topic = statusMap(surfaces["src/pages/topic/[domain]/[slug].astro"], "/topic");
    expect(study).toEqual([
      "none=Not marked",
      "read=Read",
      "ready=Interview ready",
      "review=Needs review",
      "shaky=Shaky",
    ]);
    expect(topic, "/topic says a section state differently from /study").toEqual(study);
  });

  it('no learning surface says "not visited"', () => {
    // An empty store means "nothing recorded on this device", not "never done".
    for (const [file, code] of Object.entries(surfaces)) {
      expect(code.toLowerCase(), `${file} claims what no store records`).not.toContain(
        "not visited",
      );
    }
  });
});

describe("the reading contract stays global.css's own", () => {
  it("no learning surface re-declares a reading-contract token", () => {
    // Converted from the foundation's "declares no reading-contract token". A
    // `--prose-body` on any wrapper beats the inherited `html[data-text-size]`
    // value and silently disables the text-size control (§15.8); a `--measure*` or
    // `--prose-bleed` would make the measured line depend on emit order.
    for (const [file, code] of Object.entries(surfaces)) {
      const css = styleOf(code);
      for (const frozen of ["--measure", "--measure-wide", "--prose-bleed", "--prose-body"]) {
        expect(css, `${file} re-declares ${frozen}`).not.toMatch(
          new RegExp(`(^|[;{\\s])${frozen}\\s*:`),
        );
      }
    }
  });
});

describe("GRAFT 2 — the study page's plate keeps the gated bleed", () => {
  const css = styleOf(surfaces["src/pages/study/[domain]/[slug].astro"]);

  it("the figure's bleed rule sits inside >=1024px, like the frozen one", () => {
    const rule = css.match(
      /\.study-page \.study-prose > figure\.atl-plate\s*\{\s*width:\s*max\(var\(--measure-wide\)/,
    );
    expect(rule, "the plate's bleed rule is gone").toBeTruthy();
    const at = rule!.index!;
    const gate = css.lastIndexOf("@media (min-width: 1024px)", at);
    expect(gate, "the plate's bleed rule is not gated").toBeGreaterThan(-1);
    // Still INSIDE that block: its braces have not closed before the rule.
    let depth = 0;
    for (const ch of css.slice(gate, at)) {
      if (ch === "{") depth++;
      else if (ch === "}") depth--;
    }
    expect(depth, "the 1024px block closes before the plate rule").toBeGreaterThanOrEqual(1);
  });

  it("the plated block fills its figure instead of bleeding a second time", () => {
    const inner = css.match(
      /\.study-page \.study-prose > figure\.atl-plate > pre,\s*\.study-page \.study-prose > figure\.atl-plate > table\s*\{([^}]*)\}/,
    );
    expect(inner, "the plated block rule is gone").toBeTruthy();
    expect(inner![1]).toMatch(/width:\s*100%/);
    expect(inner![1]).toMatch(/max-width:\s*none/);
  });
});
