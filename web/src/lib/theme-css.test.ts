/**
 * Guards two CSS invariants in `src/styles/global.css` that fail SILENTLY —
 * the page still builds, still renders, and looks *almost* right, so neither
 * `astro check` nor a visual glance catches them.
 *
 * Both were real regressions found by pixel-diffing the built site:
 *
 *  1. The fixed grid backdrop is a `body::before` at `z-index: -1`. A negative
 *     z-index only escapes *behind* its own element's background if that
 *     element has none — so the moment <body> regains a `background-color`,
 *     the grid becomes pixel-identical to not existing at all.
 *
 *  2. `--color-primary-contrast` is the label color for text sitting on the
 *     saturated primary / correct / incorrect fills. In the dark theme those
 *     fills are bright and high-chroma, so a white label fails WCAG AA on
 *     every one of them (2.4–3.8:1). It must stay near-black there.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(
  fileURLToPath(new URL("../styles/global.css", import.meta.url)),
  "utf8",
);

/** Body of the first `<selector> { … }` block (naive but fine for our rules). */
function ruleBody(selector: string): string {
  // Match the selector at the start of a line (allowing indentation), then
  // capture up to the first closing brace — none of the rules we assert on
  // contain nested blocks.
  const re = new RegExp(`^\\s*${selector}\\s*\\{([^}]*)\\}`, "m");
  const m = css.match(re);
  if (!m) throw new Error(`rule not found in global.css: ${selector}`);
  return m[1];
}

describe("fixed grid backdrop (body::before) stays visible", () => {
  it("declares the grid on body::before as a fixed, inert, behind-content layer", () => {
    const body = ruleBody("body::before");
    expect(body).toMatch(/position:\s*fixed/);
    expect(body).toMatch(/z-index:\s*-1/);
    expect(body).toMatch(/pointer-events:\s*none/);
    expect(body).toMatch(/linear-gradient/);
  });

  it("does NOT set a background-color on body (it would hide the z-index:-1 grid)", () => {
    const body = ruleBody("body");
    expect(body).not.toMatch(/background-color\s*:/);
    // `background:` shorthand would also paint a color — reject it too.
    expect(body).not.toMatch(/(^|[;\s])background\s*:/);
  });

  it("keeps the page base color on html instead", () => {
    expect(ruleBody("html")).toMatch(/background-color:\s*var\(--color-bg\)/);
  });

  it("never reintroduces background-attachment: fixed (cannot be composited)", () => {
    // Strip comments first — the rule above documents the old approach by
    // name, and that prose must not trip this assertion.
    const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(/background-attachment:\s*fixed/);
  });
});

describe("--color-primary-contrast passes WCAG AA on its fills", () => {
  /** Relative luminance per WCAG 2.x. */
  function luminance([r, g, b]: number[]): number {
    const [R, G, B] = [r, g, b].map((v) => {
      const c = v / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * R + 0.7152 * G + 0.0722 * B;
  }
  function contrast(a: number[], b: number[]): number {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  function hex(h: string): number[] {
    const s = h.replace("#", "");
    return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
  }

  /** Read a token's value from the dark-theme (`:root`) block. */
  function darkToken(name: string): string {
    const root = css.slice(0, css.indexOf('[data-theme="light"]'));
    const m = root.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
    if (!m) throw new Error(`dark token not found: ${name}`);
    return m[1];
  }

  const label = darkToken("--color-primary-contrast");

  // Every dark-theme fill that uses --color-primary-contrast as its label.
  const fills = [
    ["--color-primary", 4.5],
    ["--color-primary-hover", 4.5],
    ["--color-correct", 4.5],
    ["--color-incorrect", 4.5],
  ] as const;

  for (const [token, min] of fills) {
    it(`label on ${token} clears ${min}:1`, () => {
      const ratio = contrast(hex(label), hex(darkToken(token)));
      expect(ratio).toBeGreaterThanOrEqual(min);
    });
  }
});

// --- Reader settings: four themes, six accents, scheme selectors ---------------
//
// Plan 2026-12-15-reader-settings-typography, Task A2. `data-theme` is the RESOLVED
// theme (dark | light | sepia | midnight) and `data-scheme` its family (dark for
// dark + midnight, light for light + sepia). Token blocks key on `data-theme`; every
// other scheme-dependent rule keys on `data-scheme`, so sepia gets the light code
// colours and midnight the dark ones without a rule per theme.

/** `--name: value;` pairs of the block opened by `selector` at the start of a line. */
function blockTokens(source: string, selector: string): Map<string, string> {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = source.match(new RegExp(`^${esc}\\s*\\{([^}]*)\\}`, "m"));
  if (!m) throw new Error(`block not found: ${selector}`);
  const out = new Map<string, string>();
  for (const d of m[1].matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(d[1], d[2].trim());
  return out;
}
/** Source with comments stripped: prose that quotes a selector must not count. */
const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
/** Index of the block opened by `selector` at the start of a line (-1 if absent). */
function blockAt(source: string, selector: string): number {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return source.search(new RegExp(`^${esc}\\s*\\{`, "m"));
}

describe("sepia and midnight are full themes", () => {
  const dark = blockTokens(code, ':root,\n[data-theme="dark"]');
  // Themed = every colour, gradient and shadow token plus the grid line. Layout,
  // spacing, type, radius and motion tokens live on :root only and are inherited.
  const themed = [...dark.keys()].filter(
    (n) => /^--(color|grad|shadow)-/.test(n) || n === "--grid-line",
  );

  it("the dark block has a themed token set worth checking", () => {
    expect(themed.length).toBeGreaterThanOrEqual(30);
    expect(themed).toContain("--color-primary");
    expect(themed).toContain("--grad-primary");
    expect(themed).toContain("--shadow-lg");
  });

  for (const [theme, scheme] of [
    ["light", "light"],
    ["sepia", "light"],
    ["midnight", "dark"],
  ] as const) {
    it(`[data-theme="${theme}"] overrides every themed token the dark block declares`, () => {
      const block = blockTokens(code, `[data-theme="${theme}"]`);
      const missing = themed.filter((n) => !block.has(n));
      expect(missing, `${theme} silently shows the dark value of these`).toEqual([]);
    });

    it(`[data-theme="${theme}"] sets color-scheme: ${scheme}`, () => {
      const esc = `[data-theme="${theme}"]`.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const body = code.match(new RegExp(`^${esc}\\s*\\{([^}]*)\\}`, "m"))![1];
      expect(body).toMatch(new RegExp(`color-scheme:\\s*${scheme}\\s*;`));
    });
  }
});

describe("accent blocks: one per accent per scheme, plus sepia", () => {
  const ACCENT_TOKENS = [
    "--color-primary",
    "--color-primary-hover",
    "--color-primary-contrast",
    "--color-accent",
    "--color-accent-soft",
    "--color-focus",
    "--color-glow",
    "--grad-primary",
    "--color-on-grad",
  ];
  const lightTheme = blockAt(code, '[data-theme="light"]');

  for (const accent of ["blue", "green", "violet", "rose", "mono"]) {
    const selectors = [
      `[data-scheme="dark"][data-accent="${accent}"]`,
      `[data-scheme="light"][data-accent="${accent}"]`,
      `[data-theme="sepia"][data-accent="${accent}"]`,
    ];
    for (const sel of selectors) {
      it(`${sel} declares the 9 accent tokens and nothing else`, () => {
        const block = blockTokens(code, sel);
        expect([...block.keys()].sort()).toEqual([...ACCENT_TOKENS].sort());
        // The focus ring is the accent's own text-safe primary.
        expect(block.get("--color-focus")).toBe(block.get("--color-primary"));
      });
    }

    it(`${accent}: the sepia row comes after the light row (equal specificity)`, () => {
      const light = blockAt(code, selectors[1]);
      const sepia = blockAt(code, selectors[2]);
      expect(light).toBeGreaterThan(lightTheme);
      expect(sepia).toBeGreaterThan(light);
    });
  }
});

describe("scheme-dependent rules key on data-scheme, not data-theme", () => {
  const read = (rel: string) =>
    readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8").replace(
      /\/\*[\s\S]*?\*\//g,
      "",
    );

  it('global.css names [data-theme="light"] only as the light token block', () => {
    const hits = [...code.matchAll(/\[data-theme="light"\]/g)].map((m) => m.index);
    expect(hits).toEqual([blockAt(code, '[data-theme="light"]')]);
  });

  for (const file of ["depth.css", "quickcheck.css"]) {
    it(`${file} has no [data-theme="light"] selector`, () => {
      expect(read(`../styles/${file}`)).not.toContain('[data-theme="light"]');
    });
  }

  it("the Shiki light token colours switch on the light scheme", () => {
    expect(code).toMatch(/\[data-scheme="light"\] \.prose \.astro-code,/);
  });
});

// --- Reader settings: "Reduce motion & 3D" equals the OS preference -------------
//
// The panel promises the setting "turns off tilt, flips and transitions". depth.css
// keys every 3D rule on `:root:not([data-motion="reduced"])`, but the rest of the
// site gates motion behind `prefers-reduced-motion: no-preference`, which the
// attribute cannot switch off. So global.css carries one block that neutralises it
// all under `html[data-motion="reduced"]`, mirroring what the OS preference does
// (and Astro's own reduced-motion rule for view transitions), and quickcheck.css
// mirrors its own `reduce` block. Without these the setting is a silent no-op
// everywhere but depth.css.

describe('html[data-motion="reduced"] turns motion off like the OS preference', () => {
  const R = String.raw`html\[data-motion="reduced"\]`;
  /** Body of the rule whose selector list matches `selectorRe` at a line start. */
  function ruleMatching(source: string, selectorRe: string): string {
    const m = source.match(new RegExp(`^${selectorRe}\\s*\\{([^}]*)\\}`, "m"));
    if (!m) throw new Error(`rule not found: ${selectorRe}`);
    return m[1];
  }

  it("cuts every animation and transition to a near-zero, single run", () => {
    const body = ruleMatching(
      code,
      String.raw`${R} \*,\s*${R} \*::before,\s*${R} \*::after`,
    );
    expect(body).toMatch(/animation-duration:\s*0?\.01ms\s*!important/);
    expect(body).toMatch(/animation-iteration-count:\s*1\s*!important/);
    expect(body).toMatch(/transition-duration:\s*0?\.01ms\s*!important/);
    expect(body).toMatch(/scroll-behavior:\s*auto\s*!important/);
  });

  it("drops the root's smooth scroll (the `*` rule does not reach <html>)", () => {
    expect(ruleMatching(code, R)).toMatch(/scroll-behavior:\s*auto/);
  });

  it("disables view transitions, as Astro does under prefers-reduced-motion", () => {
    const vt = ruleMatching(
      code,
      String.raw`${R}::view-transition-group\(\*\),\s*${R}::view-transition-old\(\*\),\s*${R}::view-transition-new\(\*\)`,
    );
    expect(vt).toMatch(/animation:\s*none\s*!important/);
    expect(ruleMatching(code, String.raw`${R} \[data-astro-transition-scope\]`)).toMatch(
      /animation:\s*none\s*!important/,
    );
  });

  it("comes after every motion rule in global.css, so equal-weight rules cannot undo it", () => {
    const last = Math.max(
      ...[...code.matchAll(/prefers-reduced-motion:\s*no-preference/g)].map((m) => m.index!),
    );
    expect(code.search(new RegExp(`^${R} \\*,`, "m"))).toBeGreaterThan(last);
  });

  it("quickcheck.css mirrors its prefers-reduced-motion: reduce block", () => {
    const qc = readFileSync(
      fileURLToPath(new URL("../styles/quickcheck.css", import.meta.url)),
      "utf8",
    ).replace(/\/\*[\s\S]*?\*\//g, "");
    const os = qc.match(/@media \(prefers-reduced-motion: reduce\) \{\s*([^{}]+)\{([^}]*)\}/);
    expect(os, "quickcheck.css lost its reduce block").toBeTruthy();
    const osSelectors = os![1].split(",").map((s) => s.trim());
    const mirrored = ruleMatching(
      qc,
      osSelectors.map((s) => `${R} ${s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).join(String.raw`,\s*`),
    );
    expect(mirrored.replace(/\s+/g, " ").trim()).toBe(os![2].replace(/\s+/g, " ").trim());
  });
});
