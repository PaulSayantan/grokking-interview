/**
 * depth.ts — the ONE script behind the site's 3D layer (src/styles/depth.css).
 *
 * Two behaviours, both delegated on `document` so they need no per-element
 * binding and survive every ClientRouter swap without a rebind:
 *
 *  1. Pointer tilt for `.d3-tilt`: writes --d3-rx/--d3-ry (degrees) and
 *     --d3-gx/--d3-gy (glare origin, %) from the pointer's offset inside the
 *     card, one write per animation frame. Never bound on touch / coarse
 *     pointers / reduced motion (the OS preference OR the reader's "Reduce
 *     motion & 3D" setting, `html[data-motion="reduced"]`), so a phone can
 *     never get a stuck tilt.
 *  2. Flip toggles for `[data-d3-flip-toggle]`: flips the closest `.d3-flip`,
 *     keeps `aria-pressed` and the hidden face's `inert`/`aria-hidden` in sync,
 *     and marks the card `data-animating` for the duration so the compositor
 *     layer is only promoted while it is actually turning.
 */

const MAX_ROT = 9; // degrees; kept small so text stays legible mid-tilt

const fine = () =>
 document.documentElement.dataset.motion !== "reduced" &&
 window.matchMedia(
  "(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)",
 ).matches;

let active: HTMLElement | null = null;
let px = 0;
let py = 0;
let raf = 0;

function paint() {
 raf = 0;
 const el = active;
 if (!el) return;
 const r = el.getBoundingClientRect();
 if (r.width === 0 || r.height === 0) return;
 const nx = Math.min(1, Math.max(0, (px - r.left) / r.width));
 const ny = Math.min(1, Math.max(0, (py - r.top) / r.height));
 const max =
  parseFloat(getComputedStyle(el).getPropertyValue("--d3-max-rot")) || MAX_ROT;
 el.style.setProperty("--d3-ry", `${((nx - 0.5) * 2 * max).toFixed(2)}deg`);
 el.style.setProperty("--d3-rx", `${((0.5 - ny) * 2 * max).toFixed(2)}deg`);
 el.style.setProperty("--d3-gx", `${(nx * 100).toFixed(1)}%`);
 el.style.setProperty("--d3-gy", `${(ny * 100).toFixed(1)}%`);
}

function reset(el: HTMLElement) {
 el.removeAttribute("data-tilting");
 el.style.removeProperty("--d3-rx");
 el.style.removeProperty("--d3-ry");
 el.style.removeProperty("--d3-gx");
 el.style.removeProperty("--d3-gy");
}

function onMove(e: PointerEvent) {
 if (!fine()) {
  // Motion was just turned off (the reader setting or the OS) mid-tilt: settle
  // the card instead of leaving it frozen at its last angle.
  if (active) onLeaveDoc();
  return;
 }
 const el = (e.target as Element | null)?.closest?.(
  ".d3-tilt",
 ) as HTMLElement | null;
 if (el !== active) {
  if (active) reset(active);
  active = el;
  if (el) el.dataset.tilting = "1";
 }
 if (!el) return;
 px = e.clientX;
 py = e.clientY;
 if (!raf) raf = requestAnimationFrame(paint);
}

function onLeaveDoc() {
 if (active) reset(active);
 active = null;
}

/** Flip a `.d3-flip` card. Exported so islands (Preact) can drive it too. */
export function setFlipped(card: HTMLElement, flipped: boolean) {
 card.dataset.flipped = flipped ? "1" : "0";
 const front = card.querySelector<HTMLElement>(".d3-flip__front");
 const back = card.querySelector<HTMLElement>(".d3-flip__back");
 for (const [face, shown] of [
  [front, !flipped],
  [back, flipped],
 ] as const) {
  if (!face) continue;
  face.toggleAttribute("inert", !shown);
  face.setAttribute("aria-hidden", shown ? "false" : "true");
 }
 card.dataset.animating = "1";
 window.setTimeout(() => delete card.dataset.animating, 600);
}

function onClick(e: MouseEvent) {
 const btn = (e.target as Element | null)?.closest?.(
  "[data-d3-flip-toggle]",
 ) as HTMLElement | null;
 if (!btn) return;
 const card = btn.closest(".d3-flip") as HTMLElement | null;
 if (!card) return;
 const next = card.dataset.flipped !== "1";
 setFlipped(card, next);
 if (btn.hasAttribute("aria-pressed"))
  btn.setAttribute("aria-pressed", String(next));
 // A toggle on the back face flips back; move focus to the front's toggle so
 // the keyboard user is not left on an inert element.
 const target = card.querySelector<HTMLElement>(
  `${next ? ".d3-flip__back" : ".d3-flip__front"} [data-d3-flip-toggle]`,
 );
 if (target && target !== btn) target.focus({ preventScroll: true });
}

/** Write `--d3-depth` on every `[data-d3-depth]` under root. Pages set the
 *  attribute from their own progress read; this only maps it to the CSS var. */
export function hydrateDepth(root: ParentNode = document) {
 root.querySelectorAll<HTMLElement>("[data-d3-depth]").forEach((el) => {
  el.style.setProperty("--d3-depth", el.dataset.d3Depth || "0");
 });
}

declare global {
 interface Window {
  __d3?: 1;
 }
}

if (!window.__d3) {
 window.__d3 = 1;
 document.addEventListener("pointermove", onMove, { passive: true });
 document.addEventListener("pointerleave", onLeaveDoc);
 document.addEventListener("pointercancel", onLeaveDoc);
 document.addEventListener("click", onClick);
 document.addEventListener("astro:page-load", () => {
  active = null;
  hydrateDepth();
 });
 hydrateDepth();
}
