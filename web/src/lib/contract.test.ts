/**
 * Guards CONTRACT.md against the code it describes — the drift a unit test cannot
 * see, because every other test in this suite reads the SOURCE and agrees with
 * itself.
 *
 * Four holes this file exists to close (CONTRACT.md §13.6):
 *
 *  1. WIRING. `plates.test.ts` imports the plate transform and exercises it
 *     directly. Deleting the one line in `astro.config.mjs` that registers
 *     `rehypePlates` takes 4,868 plates off the corpus and leaves all 338 other
 *     tests green. Same for its POSITION: it must run last, after Shiki, or the
 *     caption loses its language word with no error.
 *  2. THE NUMBERS THIS DOCUMENT QUOTES. §13 quotes `--st-header-h` (as the alias
 *     it superseded), the `--prose-body` sizes and the reading contract's own
 *     figures. A doc that quotes a stale number is worse than one that quotes
 *     none, because the next agent trusts it. (The foundation's own numbers, the
 *     46px `--atl-locator-h`, the two `--atl-t-ph*` steps and `--atl-node-ring`'s
 *     hexes, left with AtlasFoundation.astro in Phase 2, Task 2.3; §13 keeps them
 *     as history, and `atlas-css.test.ts` proves no source declares them.)
 *  3. THE GRAFT 3 WITHDRAWAL. Each surface test checks its OWN page; only a
 *     cross-surface check can prove that §13.1 still records WHY the bare-letter
 *     accelerators were removed and that no surface has quietly re-added one.
 *  4. THE GUARD ITSELF. `check:marketing` is the gate that keeps global.css
 *     byte-frozen. Nothing asserted that the script still contains that half.
 *
 * It also fails when a new `src/lib` module or a new pipeline plugin lands
 * undocumented, which is how §1, §2 and §5 fell behind in the first place.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (rel: string) =>
  readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

const contractRaw = read("../../CONTRACT.md");
/**
 * Whitespace-collapsed. The document is hard-wrapped at ~96 columns, so any
 * quoted value longer than a few characters spans a newline in the prose while
 * being one line in the source; comparing raw text would fail on the wrap, not
 * on the fact.
 */
const doc = contractRaw.replace(/\s+/g, " ");

const config = read("../../astro.config.mjs");
const pkg = JSON.parse(read("../../package.json"));
const baseLayout = read("../layouts/BaseLayout.astro");

/**
 * The shell sources that may bind document-level keys (plan Tasks 0.2 and 1.6,
 * and the reader panel's Escape, plan 2026-12-15 Task B1).
 */
const shellKeySources: Record<string, string> = {
  "BaseLayout.astro": baseLayout,
  "palette-loader.ts": read("../scripts/palette-loader.ts"),
  "tools.ts": read("../scripts/tools.ts"),
  "reader-panel.ts": read("../scripts/reader-panel.ts"),
};

/** Source with block and line comments removed, so prose that quotes code cannot match. */
function stripComments(src: string): string {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/**
 * The body of every `addEventListener("keydown", …)` handler in `src`: an inline
 * function's own braces, or the declaration of a handler passed by name. Brace-
 * matched rather than regexed; a handler that cannot be found fails the test.
 */
function keydownHandlers(src: string, file: string): string[] {
  const bodies: string[] = [];
  for (const m of src.matchAll(/addEventListener\(\s*["']keydown["']\s*,\s*/g)) {
    const after = (m.index ?? 0) + m[0].length;
    const named = src.slice(after).match(/^([A-Za-z_$][\w$]*)\s*[,)]/);
    let start = after;
    if (named) {
      const decl = new RegExp(
        `function\\s+${named[1]}\\s*\\(|(?:const|let|var)\\s+${named[1]}\\s*=`,
      ).exec(src);
      if (!decl) throw new Error(`${file}: keydown handler ${named[1]} is not declared here`);
      start = decl.index;
    }
    const open = src.indexOf("{", start);
    let depth = 0;
    for (let i = open; i < src.length; i++) {
      if (src[i] === "{") depth++;
      else if (src[i] === "}" && --depth === 0) {
        bodies.push(src.slice(start, i + 1));
        break;
      }
    }
  }
  return bodies;
}

const pages: Record<"study" | "topic" | "domain", string> = {
  study: read("../pages/study/[domain]/[slug].astro"),
  topic: read("../pages/topic/[domain]/[slug].astro"),
  domain: read("../pages/domain/[domain].astro"),
};

// --- 1. the markdown pipeline is WIRED, not merely written ----------------

describe("the markdown pipeline matches §1", () => {
  /** The `rehypePlugins: [ … ]` array, brace-matched rather than regexed. */
  const rehypeArray = (() => {
    const at = config.indexOf("rehypePlugins:");
    expect(at, "astro.config.mjs must configure rehypePlugins").toBeGreaterThan(
      -1,
    );
    const open = config.indexOf("[", at);
    let depth = 0;
    for (let i = open; i < config.length; i++) {
      if (config[i] === "[") depth++;
      else if (config[i] === "]" && --depth === 0)
        return config.slice(open + 1, i);
    }
    throw new Error("unterminated rehypePlugins array");
  })();

  it("registers the GRAFT 2 plate pass at all", () => {
    expect(config).toMatch(
      /import\s+rehypePlates\s+from\s+"\.\/plugins\/rehype-plates\.mjs"/,
    );
    expect(rehypeArray).toContain("rehypePlates");
  });

  it("keeps it LAST, so it reads the language Shiki emitted", () => {
    // Shiki runs before every user rehype plugin, and the pass numbers the final
    // tree. Anything registered after it would renumber or re-wrap.
    const entries = rehypeArray
      .split("\n")
      .map((l) => l.replace(/\/\/.*$/, "").trim())
      .filter((l) => /^[A-Za-z[]/.test(l));
    expect(entries[entries.length - 1].replace(/,$/, "")).toBe("rehypePlates");
  });

  it("documents every plugin file it loads, and loads every file in plugins/", () => {
    const imported = [
      ...config.matchAll(/from\s+"\.\/plugins\/([\w-]+\.mjs)"/g),
    ].map((m) => m[1]);
    const onDisk = readdirSync(
      fileURLToPath(new URL("../../plugins", import.meta.url)),
    )
      .filter((f) => f.endsWith(".mjs"))
      .sort();
    expect(imported.sort()).toEqual(onDisk);
    for (const file of onDisk) {
      expect(
        doc,
        `${file} is registered but undocumented in CONTRACT.md`,
      ).toContain(file);
    }
  });
});

// --- 2. every number this document quotes ---------------------------------

describe("the values §13 quotes are the values the code ships", () => {
  /** A `--token: value;` declaration, first occurrence, from a source file. */
  function decl(source: string, token: string): string {
    const m = source.match(new RegExp(`${token}:\\s*([^;]+);`));
    if (!m) throw new Error(`no declaration for ${token}`);
    return m[1].trim().replace(/\s+/g, " ");
  }
  it("the study page's header offset is the number §13.5 prints", () => {
    // RE-BASELINED for the Command shell (plan Tasks 0.2 + 0.4). This used to
    // compare the doc against a literal `68px` (the old 69px header, minus a 1px
    // tuck). The header now publishes one height, `--hdr-h`, and the doc must
    // quote it exactly — and the header's px figure beside it.
    //
    // RE-BASELINED again (Phase 1, Task 1.3). The study page used to alias it as
    // `--st-header-h: var(--hdr-h)` for the atlas locator. The locator is gone, so
    // the alias is too: the page's sticky panels read `top: var(--hdr-h)` itself,
    // and keeps no header token (or number) of its own.
    const st = "var(--hdr-h)";
    const hdr = decl(baseLayout, "--hdr-h");
    expect(pages.study, "the study page re-declared a header alias").not.toMatch(
      /--st-header-h\s*:/,
    );
    for (const file of ["../components/RoutePanel.astro", "../components/OutlineRail.astro"]) {
      expect(read(file), `${file} sticks under the header by --hdr-h`).toMatch(
        /top:\s*var\(--hdr-h\)/,
      );
    }
    expect(doc, "§13.5 still records the alias it superseded").toContain(
      `--st-header-h: ${st}`,
    );
    const rem = hdr.match(/^([\d.]+)rem$/);
    expect(rem, `--hdr-h is a rem length, got ${hdr}`).not.toBeNull();
    const px = Number(rem![1]) * 16;
    expect(doc, "§7/§13.5 quote the header's height and its px").toContain(
      `--hdr-h: ${hdr}\` (${px}px)`,
    );
    // …and no stale copy survives anywhere else in the document.
    const quoted = (re: RegExp) => [...doc.matchAll(re)].map((m) => m[1]);
    for (const v of quoted(/--st-header-h:\s*(var\([^)]*\)|[^\s`;,)]+)/g)) {
      expect(v, "CONTRACT.md quotes a stale --st-header-h").toBe(st);
    }
    for (const v of quoted(/--hdr-h:\s*([^\s`;,)]+)/g)) {
      expect(v, "CONTRACT.md quotes a stale --hdr-h").toBe(hdr);
    }
  });

  it("the prose body and its text-size contract are quoted verbatim", () => {
    // Re-baselined (Phase 1, Task 1.2). This used to quote GRAFT 1's raised
    // `--atl-prose-body` clamp (17.2 -> 19.8px). global.css now owns the body:
    // 18px by default and 17 / 18 / 20px by `html[data-text-size]`. (Phase 2,
    // Task 2.3: the foundation it also checked is deleted.)
    //
    // Re-baselined again (reader settings plan, Task A2): the three rem sizes
    // became ONE formula, the pack's M px x `--size-k`, with s / m / l / xl =
    // 0.8889 / 1 / 1.1111 / 1.2222. Phase 1 suspended the DOC half while §8 still
    // quoted the three rems; Phase 3 wrote §16.4, and both halves are checked
    // again: the formula verbatim, and each step as its own §16.4 table row, so a
    // step that moves in global.css (or a size that is added or dropped) fails here.
    const globalCss = read("../styles/global.css");
    const bodies = [...globalCss.matchAll(/--prose-body:\s*([^;]+);/g)].map((m) => m[1].trim());
    expect(bodies, "one --prose-body, the pack formula").toEqual([
      "calc(var(--pack-px) * var(--size-k) / 16 * 1rem)",
    ]);
    expect(doc, "§16.4 quotes the --prose-body formula").toContain(`--prose-body: ${bodies[0]}`);
    const steps = [...globalCss.matchAll(/html\[data-text-size="(\w+)"\]\s*\{\s*--size-k:\s*([\d.]+);/g)].map(
      (m) => [m[1], m[2]] as const,
    );
    expect(steps.map(([size, k]) => `${size}=${k}`)).toEqual(["s=0.8889", "m=1", "l=1.1111", "xl=1.2222"]);
    for (const [size, k] of steps) {
      expect(doc, `§16.4's text-size table has no row \`${size}\` = --size-k ${k}`).toContain(
        `| \`${size}\` | \`--size-k: ${k}\` |`,
      );
    }
    // …and the table has no row for a size the source does not declare.
    const docRows = [...doc.matchAll(/\| `(\w+)` \| `--size-k: ([\d.]+)` \|/g)].map((m) => `${m[1]}=${m[2]}`);
    expect(docRows, "§16.4 lists exactly the source's --size-k steps").toEqual(
      steps.map(([size, k]) => `${size}=${k}`),
    );
  });

  it("the frozen reading contract's figures appear in BOTH doc and source", () => {
    // The measure is global.css's own since the Phase 1 re-baseline (the study
    // page's 79ch override is gone), so its number is checked there, doc and
    // source alike, and must never drift silently between them.
    //
    // Re-baselined (reader settings plan, Task A2): `--measure` is no longer the
    // measured 66ch but `--reader-cpl` characters of the pack's body face. Phase 1
    // suspended the DOC half; Phase 3 documented the formula in §16.4 (and §8's
    // re-baseline table), so it is checked verbatim again, as `--measure: 66ch` was.
    const measure = decl(read("../styles/global.css"), "--measure");
    expect(measure).toBe("calc(var(--reader-cpl) * var(--pack-cw) * var(--prose-body))");
    expect(doc, "§16.4 quotes the --measure formula").toContain(`--measure: ${measure}`);
    // Re-baselined (Phase 1, Task 1.3): the TOC's flush-right pin,
    // `margin-right: calc(1rem - (100vw - 100%) / 2)`, left this list with the
    // atlas spine (spec §1 overrides §13.2's right-pinned TOC).
    //
    // Re-baselined (reader settings plan, Phase 1 follow-ups): the desktop
    // leading and block gap now follow the reader. The leading is the pack's
    // `--pack-lh` plus the Line spacing offset, minus the 0.02 that made the
    // shipped 1.68 out of Inter's 1.7 (the :root fallbacks still give 1.68); the
    // gap is 1.35em times `--gap-k` (compact). Phase 1 suspended the DOC half of
    // the leading; Phase 3 restored it: §15.10 and §16.4 quote both formulas, so
    // each figure is checked in BOTH doc and source again, on the value half (the
    // doc may quote it without the property name), and the 1.68 the fallbacks
    // still give stays named.
    const frozen = [
      "line-height: calc(var(--pack-lh) + var(--lh-offset) - 0.02)",
      "margin-top: calc(1.35em * var(--gap-k))",
    ];
    for (const value of frozen) {
      expect(pages.study, `${value} left the study page`).toContain(value);
      const half = value.split(": ")[1];
      expect(doc, `${half} is no longer named in CONTRACT.md`).toContain(half);
    }
    expect(doc, "§15.10 no longer names the 1.68 the fallbacks give").toContain("1.68");
    expect(doc).toContain("1.35em");
  });

  it("the frozen bleed list still has exactly TWO selectors, doc and CSS agreeing", () => {
    const list = ".prose > pre, .prose > table";
    // global.css writes the two selectors on two lines; `study-css.test.ts`
    // collapses whitespace before its exact-string lookup, so this does too —
    // matching that test's notion of "verbatim", not a stricter one.
    const globalCss = read("../styles/global.css").replace(/\s+/g, " ");
    expect(globalCss).toContain(list);
    expect(doc, "§13.1 must keep quoting the frozen list verbatim").toContain(
      list,
    );
    expect(list.split(",").length).toBe(2);
    // The figure wrapper is a SEPARATE rule; the doc names it as such.
    // Re-pointed (Phase 2, Task 2.3): the rule lived in AtlasFoundation.astro as
    // `.atl .prose > figure.atl-plate`; it is the study page's own now (§15.10).
    const plateRule = ".study-page .study-prose > figure.atl-plate";
    expect(pages.study).toContain(plateRule);
    expect(doc, "§15.10 names the plate's own bleed rule").toContain(plateRule);
  });
});

// --- 3. GRAFT 3 is withdrawn, in the doc AND in all three pages ----------

/**
 * §13.1 used to carry a binding table and this section used to compare it against
 * the three `ROUTES` objects. GRAFT 3 was WITHDRAWN, so the doc/source agreement
 * that matters now runs the other way: the document must record the withdrawal and
 * its reason, and no page may have quietly kept a bare-letter accelerator. A
 * half-done withdrawal — code stripped, doc still promising `R`/`P`/`D`, or the
 * reverse — fails here.
 */
describe("GRAFT 3's withdrawal in §13.1 is the withdrawal the pages ship", () => {
  it("§13.1 records the withdrawal and cites WCAG 2.1.4 by number and name", () => {
    expect(doc).toMatch(/GRAFT 3 — keyboard routes[^.]*WITHDRAWN/i);
    expect(doc).toContain("2.1.4");
    expect(doc).toContain("Character Key Shortcuts");
    // The three permitted mitigations, so the next reader knows the bar.
    expect(doc).toMatch(/turn (it |the shortcut )?off/i);
    expect(doc).toMatch(/remap/i);
    expect(doc).toMatch(/only while[^.]*focus|focus[^.]*component/i);
  });

  it("§13.1 records the destructive consequence, not just the rule number", () => {
    expect(doc).toMatch(/navigat/i);
    expect(doc).toMatch(/speech/i);
    expect(doc).toMatch(/no undo|without undo/i);
  });

  it("§13.1 records both rejected alternatives, so neither is re-proposed", () => {
    // Shift+letter is still a single character, so it does not escape 2.1.4…
    expect(doc).toMatch(/Shift/);
    // …and Alt+D collides with Chrome-on-Windows' address bar.
    expect(doc).toMatch(/Alt\+D/);
  });

  it("no §13.1 binding table survives, and no doc row promises a key", () => {
    const rows = [
      ...contractRaw.matchAll(/^\| `\/(study|topic|domain)\/\*` \|/gm),
    ];
    expect(rows.length, "the withdrawn binding table is still in the doc").toBe(
      0,
    );
    expect(doc).not.toContain("__atlDomainKeys");
    expect(doc).not.toContain("__atlTopicKeys");
    expect(doc).not.toContain("__atlStudyKeys");
  });

  it("no surface declares a ROUTES map or a route-key handler", () => {
    for (const surface of ["domain", "topic", "study"] as const) {
      const src = pages[surface];
      expect(src, `${surface} re-declared ROUTES`).not.toMatch(/const ROUTES/);
      expect(src, `${surface} re-added the handler`).not.toMatch(
        /\bonRouteKey\b|\bannounceRouteKeys\b/,
      );
      expect(src, `${surface} re-added the once-only flag`).not.toMatch(
        /__atl\w*Keys/,
      );
      expect(src, `${surface} binds a document-level keydown`).not.toMatch(
        /document\.addEventListener\(\s*["']keydown["']/,
      );
      expect(src, `${surface} claims a keyboard shortcut`).not.toContain(
        "aria-keyshortcuts",
      );
      expect(src, `${surface} still prints a keycap`).not.toMatch(/<kbd\b/);
    }
  });

  it("BaseLayout binds no single-character key (only Cmd/Ctrl+K)", () => {
    // RE-BASELINED for the Command shell (plan Task 0.2). The `/` search
    // accelerator was BaseLayout's last bare-character shortcut — the same WCAG
    // 2.1.4 exposure GRAFT 3 was withdrawn for. It is gone with the Pagefind
    // dialog; the ⌘K palette's loader owns the one global key, Cmd/Ctrl+K.
    const code = stripComments(baseLayout);
    expect(code, "BaseLayout re-bound `/`").not.toMatch(
      /\.key\s*===?\s*["']\/["']/,
    );
    expect(code, "BaseLayout compares a key to a single character").not.toMatch(
      /\.key\s*===?\s*["'][^"'\\]["']/,
    );
    // Every shell keydown handler either requires Cmd/Ctrl (the palette's ⌘K) or
    // compares the key ONLY with "Escape" (tools.ts leaving zen, Task 1.6), which is
    // not a character key and so is outside WCAG 2.1.4. Anything else (a letter, a
    // digit, `switch (e.key)`, `e.code`, `keyCode`) fails.
    const modded = /\.metaKey\s*\|\|\s*\w+\.ctrlKey|\.ctrlKey\s*\|\|\s*\w+\.metaKey/;
    let handlers = 0;
    for (const [file, src] of Object.entries(shellKeySources)) {
      for (const handler of keydownHandlers(stripComments(src), file)) {
        handlers += 1;
        if (modded.test(handler)) continue;
        const keys = [...handler.matchAll(/\.key\s*[!=]==?\s*["']([^"']*)["']/g)].map(
          (m) => m[1],
        );
        expect(
          keys.length > 0 &&
            keys.every((k) => k === "Escape") &&
            !/\bswitch\s*\(\s*\w+\.key\b/.test(handler) &&
            !/\.(?:code|keyCode|which)\b/.test(handler),
          `a keydown handler in ${file} neither requires Cmd/Ctrl nor handles Escape alone`,
        ).toBe(true);
      }
    }
    expect(handlers, "the gate found no keydown handler at all").toBeGreaterThanOrEqual(2);
  });

  it("/study still never imports the retrieval module — the §13.5 bright line", () => {
    // This outlived GRAFT 3: it is why /study had no `D` route to begin with, and
    // it is still the reason /study ships no drill route at all.
    expect(pages.study).not.toMatch(/from\s+"@lib\/progress"/);
  });
});

// --- 4. the guard that keeps global.css frozen -----------------------------

describe("the gates themselves (§13.6)", () => {
  const marketing: string = pkg.scripts["check:marketing"];

  it("check:marketing still asserts global.css has not moved", () => {
    expect(marketing).toContain(
      "git diff --quiet HEAD -- src/styles/global.css",
    );
  });

  it("still greps every transform token §12's location rule names, in both marketing pages", () => {
    const sentence = doc.slice(
      doc.indexOf("if any of"),
      doc.indexOf("reappears in either"),
    );
    const banned = [...sentence.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
    // Since §14 (2026-09-19) this is a LOCATION rule, not a ban: the five CSS
    // transform tokens must live in depth.css, so the grep still lists all five.
    expect(
      banned,
      "§12's guard paragraph must list the five transform tokens",
    ).toEqual([
      "rotate",
      "perspective(",
      "translateZ",
      "matrix3d",
      "preserve-3d",
    ]);
    const unescaped = marketing.replace(/\\/g, "");
    for (const token of banned)
      expect(unescaped, `${token} no longer banned`).toContain(token);
    for (const page of ["src/pages/index.astro", "src/pages/catalog.astro"]) {
      expect(marketing).toContain(page);
    }
  });

  it("npm test is the vitest gate the doc names", () => {
    expect(pkg.scripts.test).toBe("vitest run");
    expect(doc).toContain("`vitest run`");
  });
});

// --- 5. nothing lands undocumented ---------------------------------------

describe("CONTRACT.md keeps up with the code", () => {
  it("documents every src/lib module", () => {
    const mods = readdirSync(fileURLToPath(new URL(".", import.meta.url)))
      .filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts"))
      .map((f) => f.replace(/\.ts$/, ""));
    for (const mod of mods) {
      const named =
        doc.includes(`\`${mod}.ts\``) || doc.includes(`@lib/${mod}`);
      expect(named, `src/lib/${mod}.ts is undocumented (see §5)`).toBe(true);
    }
  });

  it("§13 still carries its four rules and all six subsections", () => {
    for (const n of [7, 8, 9, 10]) {
      expect(contractRaw, `§13 rule ${n} is missing`).toMatch(
        new RegExp(`^${n}\\. \\*\\*`, "m"),
      );
    }
    for (const n of [1, 2, 3, 4, 5, 6]) {
      expect(contractRaw, `§13.${n} is missing`).toContain(`### 13.${n}`);
    }
  });

  it("names all three grafts, and the direction they came from", () => {
    for (const n of [1, 2, 3]) expect(doc).toContain(`GRAFT ${n} —`);
    expect(doc).toContain("reading-room"); // grafts 1 and 2
    expect(doc).toContain("workbench"); // graft 3, and the rejected rails
  });

  it("still records what §13.2 refuses to build", () => {
    for (const rejected of [
      "left rail and right inspector gutter are rejected",
      "serif face is rejected",
      "no per-section read/mastered state may be invented",
    ]) {
      expect(doc, `§13.2 no longer states: ${rejected}`).toContain(rejected);
    }
  });
});
