/**
 * Sequence family: message exchanges, races and failure timelines (spec §3.3).
 * Participants are columns with lifelines; each step is one row (a message, a
 * self-action, or a note), optionally inside an alt/else-style frame. The
 * reader steps through with Prev / Next / Play; "All" shows the whole
 * exchange, which is also the static figure. Phones get a numbered step list
 * (generated) instead of the columns.
 *
 * Client contract: step rows (SVG `g` and list `li`) carry `.dg-st[data-i]`
 * and `data-caption`; the controls are `button[data-seq=prev|next|play|all]`
 * and the counter `output[data-k=step]`; the figure's `data-step` is "all" or
 * the current index. Classes is-past / is-now / is-future mark the rows.
 */
import type { SeqStep, SequenceSpec } from "../schema";
import { textWidth, wrap } from "../text";
import { domId, esc, frame, markers } from "./frame";

const W = 690;
const GUTTER = 30;
const HEAD_H = 40;
const LINE = 14;

const r1 = (n: number) => Math.round(n * 10) / 10;

function who(spec: SequenceSpec, id: string): string {
  return spec.participants.find((p) => p.id === id)?.label ?? id;
}

/** One-line description of a step (text version, list view, default caption). */
export function stepText(spec: SequenceSpec, st: SeqStep): string {
  if (st.kind === "self") return `${who(spec, st.at)}: ${st.label}`;
  if (st.kind === "note") return `Note (${st.over.map((id) => who(spec, id)).join(", ")}): ${st.text}`;
  return `${who(spec, st.from)} → ${who(spec, st.to)}: ${st.label}${st.lost ? " (fails)" : ""}`;
}

const caption = (spec: SequenceSpec, st: SeqStep) => st.caption ?? stepText(spec, st);

function lines(xs: string[], x: number, y: number, anchor: string, cls: string): string {
  return xs.map((l, k) => `<text class="${cls}" x="${r1(x)}" y="${r1(y + k * LINE)}" text-anchor="${anchor}">${esc(l)}</text>`).join("");
}

function sequenceSvg(spec: SequenceSpec, uid: string): string {
  const n = spec.participants.length;
  const colW = (W - GUTTER - 8) / n;
  const cx = new Map(spec.participants.map((p, i) => [p.id, GUTTER + colW * (i + 0.5)]));
  const hw = Math.min(colW - 10, 156);

  const heads = spec.participants
    .map((p) => {
      const x = cx.get(p.id)!;
      return (
        `<g class="dg-sq-head"><rect x="${r1(x - hw / 2)}" y="6" width="${r1(hw)}" height="${HEAD_H}" rx="6"/>` +
        `<text class="dg-t" x="${r1(x)}" y="${p.detail ? 23 : 31}" text-anchor="middle">${esc(p.label)}</text>` +
        (p.detail ? `<text class="dg-t2" x="${r1(x)}" y="38" text-anchor="middle">${esc(p.detail)}</text>` : "") +
        `</g>`
      );
    })
    .join("");

  let y = 6 + HEAD_H + 26;
  const rows: string[] = [];
  const frames: string[] = [];
  const frameTop = new Map<number, number>();

  spec.steps.forEach((st, i) => {
    (spec.frames ?? []).forEach((f, fi) => {
      if (f.from === i) {
        frameTop.set(fi, y - 4);
        y += 22;
      }
    });
    const num = (yy: number) => `<text class="dg-sq-num" x="12" y="${r1(yy + 4)}" text-anchor="middle">${i + 1}</text>`;
    let body = "";
    if (st.kind === "self") {
      const x = cx.get(st.at)!;
      // Label to the right of the loop unless the lifeline is the rightmost column.
      const right = x < W - colW;
      const avail = right ? W - 6 - (x + 34) : x - 8 - GUTTER;
      const ls = wrap(st.label, Math.min(avail, 240), "body", 3);
      const h = Math.max(26, ls.length * LINE + 10);
      body =
        num(y + 6) +
        `<path class="dg-sq-msg" d="M${r1(x)} ${r1(y)} H${r1(x + 26)} V${r1(y + 16)} H${r1(x + 4)}" marker-end="url(#${uid}-a)"/>` +
        lines(ls, right ? x + 34 : x - 8, y + 4 + (ls.length === 1 ? 6 : 0), right ? "start" : "end", "dg-sq-l");
      y += h + 6;
    } else if (st.kind === "note") {
      const xs = st.over.map((id) => cx.get(id)!);
      const x0 = Math.max(GUTTER, Math.min(...xs) - (xs.length > 1 ? 46 : 92));
      const x1 = Math.min(W - 4, Math.max(...xs) + (xs.length > 1 ? 46 : 92));
      const ls = wrap(st.text, x1 - x0 - 16, "body", 3);
      const h = ls.length * LINE + 12;
      const tone = st.tone ? ` tone-${st.tone}` : "";
      body =
        num(y + h / 2 - 4) +
        `<rect class="dg-sq-note${tone}" x="${r1(x0)}" y="${r1(y - 4)}" width="${r1(x1 - x0)}" height="${r1(h)}" rx="5"/>` +
        lines(ls, (x0 + x1) / 2, y + 10, "middle", "dg-sq-nt");
      y += h + 10;
    } else {
      const xa = cx.get(st.from)!;
      const xb = cx.get(st.to)!;
      const ls = wrap(st.label, Math.max(90, Math.abs(xb - xa) - 14), "body", 3);
      const lineY = y + (ls.length - 1) * LINE + 9;
      const dir = xb > xa ? 1 : -1;
      const end = xb - dir * 2;
      const cls = `dg-sq-msg${st.reply ? " dg-dash" : ""}${st.lost ? " dg-lost" : ""}`;
      const tip = st.lost ? `<path class="dg-sq-x" d="M${r1(end - 5)} ${r1(lineY - 5)} l10 10 m0 -10 l-10 10"/>` : "";
      body =
        num(lineY - 4) +
        lines(ls, (xa + xb) / 2, y, "middle", "dg-sq-l") +
        `<path class="${cls}" d="M${r1(xa)} ${r1(lineY)} H${r1(st.lost ? end - dir * 6 : end)}"${st.lost ? "" : ` marker-end="url(#${uid}-a)"`}/>` +
        tip;
      y = lineY + 20;
    }
    rows.push(`<g class="dg-st" data-i="${i}" data-caption="${esc(caption(spec, st))}">${body}</g>`);
    (spec.frames ?? []).forEach((f, fi) => {
      if (f.to !== i) return;
      const top = frameTop.get(fi)!;
      const bottom = y - 6;
      const lab = f.label.toUpperCase();
      const tw = textWidth(lab, "label") + 16;
      frames.push(
        `<g class="dg-sq-frame"><rect x="${GUTTER - 6}" y="${r1(top)}" width="${W - GUTTER + 2}" height="${r1(bottom - top)}" rx="6"/>` +
          `<path class="dg-sq-tab" d="M${GUTTER - 6} ${r1(top + 18)} H${r1(GUTTER - 6 + tw)} L${r1(GUTTER + tw + 2)} ${r1(top + 10)} V${r1(top)}"/>` +
          `<text class="dg-eb" x="${GUTTER + 2}" y="${r1(top + 13)}">${esc(lab)}</text></g>`,
      );
      y += 6;
    });
  });

  const H = r1(y + 4);
  const lifelines = spec.participants
    .map((p) => `<line class="dg-sq-life" x1="${r1(cx.get(p.id)!)}" x2="${r1(cx.get(p.id)!)}" y1="${6 + HEAD_H}" y2="${H - 4}"/>`)
    .join("");

  return (
    `<svg class="dg-svg dg-wide" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(spec.title)}" data-uid="${uid}">` +
    markers(uid) +
    frames.join("") +
    lifelines +
    heads +
    rows.join("") +
    `</svg>`
  );
}

/** Phones: the same steps as a numbered list (spec §4). */
function sequenceList(spec: SequenceSpec): string {
  const items: string[] = [];
  spec.steps.forEach((st, i) => {
    for (const f of spec.frames ?? []) if (f.from === i) items.push(`<li class="dg-st-frame">${esc(f.label)}</li>`);
    let head: string;
    let body: string;
    if (st.kind === "self") {
      head = esc(who(spec, st.at));
      body = esc(st.label);
    } else if (st.kind === "note") {
      head = `Note · ${esc(st.over.map((id) => who(spec, id)).join(", "))}`;
      body = esc(st.text);
    } else {
      head = `${esc(who(spec, st.from))} → ${esc(who(spec, st.to))}`;
      body = esc(st.label) + (st.lost ? ` <span class="dg-st-lost">fails</span>` : "");
    }
    const kind = st.kind === "note" ? " dg-st-note" : st.kind !== "self" && st.reply ? " dg-st-reply" : "";
    items.push(
      `<li class="dg-st${kind}" data-i="${i}" data-caption="${esc(caption(spec, st))}"><span class="dg-st-who">${head}</span><span class="dg-st-what">${body}</span></li>`,
    );
  });
  return `<ol class="dg-narrow dg-steplist">${items.join("")}</ol>`;
}

export function renderSequence(spec: SequenceSpec): string {
  const uid = domId(spec.id);
  const total = spec.steps.length;
  const controls =
    `<div class="dg-group" role="group" aria-label="Steps"><span class="dg-glabel">Steps</span>` +
    `<button type="button" class="dg-btn" data-seq="prev">‹ Prev</button>` +
    `<button type="button" class="dg-btn" data-seq="next">Next ›</button>` +
    `<button type="button" class="dg-btn" data-seq="play" aria-pressed="false">Play</button>` +
    `<button type="button" class="dg-btn" data-seq="all" aria-pressed="true">All</button>` +
    `<output class="dg-step-count" data-k="step" data-total="${total}">All ${total} steps</output></div>`;

  const text =
    spec.text ??
    spec.steps.map((st, i) => {
      const f = (spec.frames ?? []).find((x) => x.from === i);
      return `${f ? `[${f.label}] ` : ""}${stepText(spec, st)}`;
    });

  return frame(spec, {
    kind: "sequence",
    controls,
    canvas: sequenceSvg(spec, uid) + sequenceList(spec),
    caption: spec.intro,
    text,
    minWidth: W,
    attrs: `data-step="all"`,
  });
}
