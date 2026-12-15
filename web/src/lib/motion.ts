/**
 * The one JS motion check (reader settings, plan 2026-12-15 Phase 2).
 *
 * `prefersReducedMotion()` is true when EITHER the OS asks for reduced motion
 * (`prefers-reduced-motion: reduce`) OR the reader's "Reduce motion & 3D"
 * setting is on (`html[data-motion="reduced"]`, set by the pre-paint script and
 * `writeReader`). The CSS already ORs the two (depth.css keys on the attribute;
 * global.css's last block neutralises every other transition); JS-driven motion
 * (a smooth `scrollTo` / `scrollIntoView`, a staggered card flip) asks this
 * instead of calling `matchMedia` itself, so the setting and the OS preference
 * stay interchangeable. `depth.ts` keeps its own combined tilt gate.
 *
 * Import-free, SSR-safe, never throws (false without a DOM).
 */
export function prefersReducedMotion(): boolean {
  try {
    if (
      typeof document !== "undefined" &&
      document.documentElement?.getAttribute("data-motion") === "reduced"
    ) {
      return true;
    }
  } catch {
    /* a partial DOM: fall through to the OS preference */
  }
  try {
    return typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
      : false;
  } catch {
    return false;
  }
}
