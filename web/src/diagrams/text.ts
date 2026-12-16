/**
 * Conservative text-width estimates for the pinned diagram fonts (Red Hat
 * Text / Red Hat Mono at fixed px, CONTRACT §17). Boxes are hand-sized, so the
 * schema uses these to reject a label that would overrun its box before a
 * browser ever renders it; the browser fit check (spec §7 "Fit") confirms.
 *
 * Mono advance is exactly 0.6 em. The proportional estimate is deliberately
 * high (0.56 em semibold, 0.53 em regular); capitals and digits run wider
 * than lowercase, so they are weighted up.
 */
export type TextKind = "title" | "body" | "mono" | "label";

const SIZE: Record<TextKind, number> = { title: 13.5, body: 12, mono: 11, label: 10.5 };

export function textWidth(s: string, kind: TextKind): number {
  const px = SIZE[kind];
  if (kind === "mono" || kind === "label") return s.length * px * 0.6;
  const em = kind === "title" ? 0.56 : 0.53;
  let w = 0;
  for (const ch of s) w += /[A-Z0-9@%#&WM]/.test(ch) ? 0.68 : /[ .,:;'|il!()\[\]]/.test(ch) ? 0.3 : em;
  return w * px;
}

/** Split text into at most `maxLines` lines that fit `width`, breaking at spaces. */
export function wrap(s: string, width: number, kind: TextKind, maxLines = 2): string[] {
  if (textWidth(s, kind) <= width) return [s];
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && textWidth(next, kind) > width && lines.length < maxLines - 1) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  lines.push(cur);
  return lines;
}
