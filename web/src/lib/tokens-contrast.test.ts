/**
 * WCAG AA for the Command token set (spec §2.1), in ALL FOUR themes and every accent.
 *
 * `theme-css.test.ts` guards the label that sits ON the dark-theme fills. This file
 * guards the other direction: every token that is used as TEXT, read against every
 * ground a page paints. The values are parsed out of the theme blocks in `global.css`
 * (`:root, [data-theme="dark"]`, `[data-theme="light"]`, `[data-theme="sepia"]`,
 * `[data-theme="midnight"]`) and the accent blocks layered on them (reader settings
 * plan, Task A2), so a re-skin that picks a pretty grey which fails 4.5:1 fails here,
 * not in a browser where it looks "almost fine".
 *
 * rgba tokens (the dark hairlines, the sheen, the glass) are skipped: they are never
 * text, and their contrast depends on what they are composited over.
 */
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const css = readFileSync(
  fileURLToPath(new URL("../styles/global.css", import.meta.url)),
  "utf8",
).replace(/\/\*[\s\S]*?\*\//g, "");

// --- WCAG arithmetic (the same helpers theme-css.test.ts uses) --------------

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

// --- the four theme blocks --------------------------------------------------

/** Body of the block opened by `selector` at the start of a line. */
function blockBody(selector: string): string {
  const esc = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = css.match(new RegExp(`^${esc}\\s*\\{([^}]*)\\}`, "m"));
  if (!m) throw new Error(`theme block not found in global.css: ${selector}`);
  return m[1];
}

/** `--name: value;` pairs of one block. */
function tokens(body: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    out.set(m[1], m[2].trim());
  }
  return out;
}

const dark = tokens(blockBody(':root,\n[data-theme="dark"]'));
const light = tokens(blockBody('[data-theme="light"]'));
const sepia = tokens(blockBody('[data-theme="sepia"]'));
const midnight = tokens(blockBody('[data-theme="midnight"]'));
const THEMES = { dark, light, sepia, midnight } as const;
type Theme = keyof typeof THEMES;
const THEME_NAMES = Object.keys(THEMES) as Theme[];

/** A token's 6-digit hex in one theme. Fails loudly if it is missing or not a hex. */
function color(theme: Theme, name: string): string {
  const v = THEMES[theme].get(name);
  expect(v, `${name} is not declared in the ${theme} block`).toBeDefined();
  expect(v, `${name} in ${theme} must be a 6-digit hex to be checked`).toMatch(
    /^#[0-9a-fA-F]{6}$/,
  );
  return v!;
}

// --- the assertions ---------------------------------------------------------

const TEXT = ["--color-text", "--color-text-muted", "--color-primary"] as const;
const GROUNDS = ["--color-bg", "--color-bg-2", "--color-surface", "--color-surface-2"] as const;

describe("text tokens clear WCAG AA (4.5:1) on every ground", () => {
  for (const theme of THEME_NAMES) {
    for (const fg of TEXT) {
      for (const bg of GROUNDS) {
        it(`${theme}: ${fg} on ${bg}`, () => {
          const ratio = contrast(hex(color(theme, fg)), hex(color(theme, bg)));
          expect(
            ratio,
            `${fg} ${color(theme, fg)} on ${bg} ${color(theme, bg)} is ${ratio.toFixed(2)}:1`,
          ).toBeGreaterThanOrEqual(4.5);
        });
      }
    }

    it(`${theme}: --color-text-faint on --color-bg`, () => {
      const ratio = contrast(
        hex(color(theme, "--color-text-faint")),
        hex(color(theme, "--color-bg")),
      );
      expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    });
  }
});

describe("--grad-primary is a fill its label can sit on", () => {
  // Spec §2.1: filled buttons use --grad-primary with --color-on-grad text.
  // A gradient is only as legible as its worst stop, so check each one.
  for (const theme of THEME_NAMES) {
    it(`${theme}: --color-on-grad clears 4.5:1 on both gradient stops`, () => {
      const grad = THEMES[theme].get("--grad-primary");
      expect(grad, `--grad-primary missing in ${theme}`).toMatch(/^linear-gradient\(/);
      const stops = grad!.match(/#[0-9a-fA-F]{6}/g) ?? [];
      expect(stops.length, "the gradient must name its stops as 6-digit hex").toBeGreaterThanOrEqual(2);
      const label = color(theme, "--color-on-grad");
      for (const stop of stops) {
        const ratio = contrast(hex(label), hex(stop));
        expect(ratio, `label on ${stop} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      }
    });
  }
});

describe("--color-primary-contrast labels the SOLID fills in every theme", () => {
  // Dark fills are bright (near-black label); light fills are deep (white label).
  // A single near-black value failed AA on all three light fills (2.99–3.85).
  for (const theme of THEME_NAMES) {
    for (const fill of ["--color-primary", "--color-primary-hover", "--color-correct", "--color-incorrect"]) {
      it(`${theme}: label on ${fill} clears 4.5:1`, () => {
        const ratio = contrast(hex(color(theme, "--color-primary-contrast")), hex(color(theme, fill)));
        expect(ratio, `${theme} label on ${fill} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

describe("every theme declares the same colour tokens", () => {
  it("every themed colour token in the dark block is overridden in light, sepia and midnight", () => {
    // Layout, spacing, type, radius and motion tokens live on :root only and are
    // inherited; colour tokens must exist in both, or light silently shows dark.
    const themed = [
      "--color-bg",
      "--color-bg-2",
      "--color-surface",
      "--color-surface-2",
      "--color-border",
      "--color-border-2",
      "--color-text",
      "--color-text-muted",
      "--color-text-faint",
      "--color-sheen",
      "--color-glass",
      "--color-glow",
      "--color-primary",
      "--color-primary-hover",
      "--color-primary-contrast",
      "--color-accent",
      "--color-accent-soft",
      "--color-focus",
      "--color-code-bg",
      "--color-correct",
      "--color-incorrect",
      "--color-correct-soft",
      "--color-incorrect-soft",
      "--color-warn",
      "--grad-primary",
      "--shadow-lg",
    ];
    for (const name of themed) {
      expect(dark.has(name), `${name} missing from the dark block`).toBe(true);
      for (const theme of ["light", "sepia", "midnight"] as const) {
        expect(THEMES[theme].has(name), `${name} missing from the ${theme} block`).toBe(true);
      }
    }
  });

  it("the shell layout tokens are declared once, on :root", () => {
    expect(dark.get("--rail-w")).toBe("3.5rem");
    expect(dark.get("--route-w")).toBe("18rem");
    expect(dark.get("--outline-w")).toBe("15.75rem");
    for (const name of ["--rail-w", "--route-w", "--outline-w"]) {
      for (const theme of ["light", "sepia", "midnight"] as const) {
        expect(THEMES[theme].has(name), `${name} should be inherited, not redeclared in ${theme}`).toBe(false);
      }
    }
  });
});

// --- the theme × accent matrix (reader settings, Task A2) ---------------------

/**
 * The tokens that win for one theme + accent, in cascade order: the theme block,
 * then the scheme's accent row (`[data-scheme][data-accent]`, (0,2,0), beats every
 * theme block), then — for sepia only — its own darker row, which comes later in the
 * sheet at the same weight. Orange is the theme block itself (no accent row).
 */
const ACCENTS = ["orange", "blue", "green", "violet", "rose", "mono"] as const;
const SCHEME: Record<Theme, "dark" | "light"> = {
  dark: "dark",
  midnight: "dark",
  light: "light",
  sepia: "light",
};
function effective(theme: Theme, accent: (typeof ACCENTS)[number]): Map<string, string> {
  const out = new Map(THEMES[theme]);
  if (accent === "orange") return out;
  const layers = [`[data-scheme="${SCHEME[theme]}"][data-accent="${accent}"]`];
  if (theme === "sepia") layers.push(`[data-theme="sepia"][data-accent="${accent}"]`);
  for (const sel of layers) for (const [k, v] of tokens(blockBody(sel))) out.set(k, v);
  return out;
}
function hexOf(set: Map<string, string>, name: string, where: string): string {
  const v = set.get(name);
  expect(v, `${name} in ${where} must be a 6-digit hex to be checked`).toMatch(/^#[0-9a-fA-F]{6}$/);
  return v!;
}

describe("theme × accent matrix clears WCAG AA (4.5:1)", () => {
  for (const theme of THEME_NAMES) {
    for (const accent of ACCENTS) {
      const where = `${theme} + ${accent}`;
      it(`${where}: primary and accent text on all four grounds`, () => {
        const set = effective(theme, accent);
        for (const fg of ["--color-primary", "--color-accent"]) {
          for (const bg of GROUNDS) {
            const a = hexOf(set, fg, where);
            const b = hexOf(set, bg, where);
            const ratio = contrast(hex(a), hex(b));
            expect(ratio, `${where}: ${fg} ${a} on ${bg} ${b} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
          }
        }
      });

      it(`${where}: --color-primary-contrast on --color-primary`, () => {
        const set = effective(theme, accent);
        const ratio = contrast(
          hex(hexOf(set, "--color-primary-contrast", where)),
          hex(hexOf(set, "--color-primary", where)),
        );
        expect(ratio, `${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
      });

      it(`${where}: --color-on-grad on both --grad-primary stops`, () => {
        const set = effective(theme, accent);
        const stops = set.get("--grad-primary")?.match(/#[0-9a-fA-F]{6}/g) ?? [];
        expect(stops.length, "the gradient must name its stops as 6-digit hex").toBe(2);
        const label = hexOf(set, "--color-on-grad", where);
        for (const stop of stops) {
          const ratio = contrast(hex(label), hex(stop));
          expect(ratio, `${where}: label on ${stop} is ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
        }
      });
    }
  }
});
