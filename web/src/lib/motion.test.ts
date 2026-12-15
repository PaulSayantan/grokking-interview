/**
 * `prefersReducedMotion()` — the one JS motion check (plan 2026-12-15 Phase 2,
 * Task B1 step 6a). JS-driven motion (a smooth scrollTo / scrollIntoView, a
 * staggered flip) must stop for EITHER the OS preference or the reader's
 * "Reduce motion & 3D" setting (`html[data-motion="reduced"]`), exactly as the
 * CSS does.
 */
import { afterEach, describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { prefersReducedMotion } from "./motion";

const read = (rel: string) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

function fakeDom(motion: string | null, osReduce: boolean | "throws" | "absent") {
  vi.stubGlobal("document", {
    documentElement: { getAttribute: (n: string) => (n === "data-motion" ? motion : null) },
  });
  vi.stubGlobal(
    "window",
    osReduce === "absent"
      ? {}
      : {
          matchMedia: (q: string) => {
            if (osReduce === "throws") throw new Error("no");
            return { matches: q === "(prefers-reduced-motion: reduce)" && osReduce };
          },
        },
  );
}

afterEach(() => vi.unstubAllGlobals());

describe("prefersReducedMotion", () => {
  it("is false with neither the setting nor the OS preference", () => {
    fakeDom("auto", false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it("is true for the reader setting alone", () => {
    fakeDom("reduced", false);
    expect(prefersReducedMotion()).toBe(true);
  });

  it("is true for the OS preference alone", () => {
    fakeDom("auto", true);
    expect(prefersReducedMotion()).toBe(true);
    fakeDom(null, true);
    expect(prefersReducedMotion()).toBe(true);
  });

  it("never throws: no window, no matchMedia, or a matchMedia that throws", () => {
    fakeDom("auto", "throws");
    expect(prefersReducedMotion()).toBe(false);
    fakeDom("reduced", "absent");
    expect(prefersReducedMotion()).toBe(true);
    vi.unstubAllGlobals();
    expect(prefersReducedMotion()).toBe(false); // node: no document, no window
  });
});

describe("the JS motion checks all go through it", () => {
  const sites = {
    "scripts/study-shell.ts": read("../scripts/study-shell.ts"),
    "components/CommandPalette.tsx": read("../components/CommandPalette.tsx"),
    "components/PracticeSession.tsx": read("../components/PracticeSession.tsx"),
    "pages/index.astro": read("../pages/index.astro"),
  };
  for (const [file, src] of Object.entries(sites)) {
    it(`${file} uses prefersReducedMotion() and no bare matchMedia reduce check`, () => {
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      expect(code).toMatch(/import\s*\{[^}]*\bprefersReducedMotion\b[^}]*\}\s*from\s*["']@lib\/motion["']/);
      expect(code).toMatch(/\bprefersReducedMotion\(\)/);
      expect(code).not.toMatch(/matchMedia\(\s*["']\(prefers-reduced-motion: reduce\)["']\s*\)/);
    });
  }
});
