/** Small DOM helpers shared by the simulation modules (client only). */
export const qa = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T[] => Array.from(root.querySelectorAll<T>(sel));
export const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T | null => root.querySelector<T>(sel);

export function press(group: Element[], on: Element | null): void {
  for (const b of group) b.setAttribute("aria-pressed", String(b === on));
}

export function setCaption(fig: HTMLElement, text: string | undefined): void {
  const cap = q(fig, ":scope > .dg-cap");
  if (cap && text !== undefined) cap.textContent = text;
}

export function out(root: ParentNode, k: string, v: string): void {
  for (const el of qa(root, `[data-k="${k}"]`)) el.textContent = v;
}

/** Parse "a b c …" numeric data attributes. */
export const nums = (s: string | undefined): number[] => (s ?? "").split(" ").map(Number);

/** Resolve any CSS colour (hex, rgb[a], color-mix) to an opaque hex plus its alpha. */
let ctx2d: CanvasRenderingContext2D | null | undefined;
export function tokenColor(value: string): { color: string; alpha: number } {
  ctx2d ??= document.createElement("canvas").getContext("2d");
  if (!ctx2d || !value) return { color: "#888888", alpha: 1 };
  ctx2d.fillStyle = "#888888";
  ctx2d.fillStyle = value;
  const v = String(ctx2d.fillStyle);
  const m = v.match(/^rgba?\(([^)]+)\)$/);
  if (!m) return { color: v, alpha: 1 };
  const [r, g, b, a = "1"] = m[1].split(",").map((x) => x.trim());
  const hex = (n: string) => Math.round(Number(n)).toString(16).padStart(2, "0");
  return { color: `#${hex(r)}${hex(g)}${hex(b)}`, alpha: Number(a) };
}


/**
 * Keep CSS2D labels inside their stage. Runs after each `CSS2DRenderer.render`,
 * which rewrites `transform` but leaves the separate `translate` property alone,
 * so the nudge composes with the projected position.
 */
export function clampLabels(stage: HTMLElement, els: Iterable<HTMLElement>, pad = 4): void {
  const sr = stage.getBoundingClientRect();
  for (const el of els) {
    if (el.style.display === "none") continue;
    const px = Number(el.dataset.dx ?? 0);
    const py = Number(el.dataset.dy ?? 0);
    const r = el.getBoundingClientRect();
    const left = r.left - px;
    const top = r.top - py;
    const dx = left < sr.left + pad ? sr.left + pad - left : left + r.width > sr.right - pad ? sr.right - pad - (left + r.width) : 0;
    const dy = top < sr.top + pad ? sr.top + pad - top : top + r.height > sr.bottom - pad ? sr.bottom - pad - (top + r.height) : 0;
    if (dx !== px || dy !== py) {
      el.dataset.dx = String(dx);
      el.dataset.dy = String(dy);
      el.style.translate = dx || dy ? `${dx}px ${dy}px` : "";
    }
  }
}
