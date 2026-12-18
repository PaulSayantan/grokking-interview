/**
 * The figure chrome every diagram family shares (spec §4 "Placement"):
 * title + family label, a control row, the canvas, a live caption, and a
 * "Text version" generated from the spec. Pure string output, deterministic,
 * every interpolated value escaped.
 */
import type { DiagramSpec } from "../schema";

export const esc = (s: unknown): string =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A DOM-safe id fragment from a spec id ("topic/01-x" → "dg-topic-01-x"). */
export const domId = (id: string): string => `dg-${id.replace(/[^a-zA-Z0-9]+/g, "-")}`;

export interface FrameParts {
  /** Family label shown beside the title, e.g. "flow". */
  kind: string;
  controls?: string;
  canvas: string;
  /** Initial caption; omitted when the family has no live caption. */
  caption?: string;
  /** Extra blocks between the caption and the text version. */
  after?: string;
  text: string[];
  /**
   * Natural width of the wide canvas in px. The wide SVG keeps ≥ 80% of it and
   * scrolls below that; a figure that also ships a `.dg-narrow` SVG swaps to it
   * on narrow screens instead (CSS container query, CONTRACT §17).
   */
  minWidth?: number;
  /** Extra figure attributes (pre-escaped), e.g. a family's initial state. */
  attrs?: string;
  /** Optional 3D view (spec §3.4): adds the 2D / 3D toggle, the scene host and the scene data. */
  view3d?: { family: "globe" | "bars" | "lag"; scene?: unknown };
}

export function frame(spec: DiagramSpec, parts: FrameParts): string {
  const style = parts.minWidth ? ` style="--dg-minw:${Math.round(parts.minWidth * 0.8)}px"` : "";
  const responsive = parts.canvas.includes("dg-narrow") ? " dg-r" : "";
  const v3 = parts.view3d;
  const toggle3d = v3
    ? buttonGroup("View", [
        { text: "2D", pressed: true, attrs: `data-view3d="2d"` },
        { text: "3D", pressed: false, attrs: `data-view3d="3d"` },
      ])
    : "";
  const host3d = v3
    ? `<div class="dg-3d" data-family3d="${v3.family}" hidden><div class="dg-3d-bar"><button type="button" class="dg-btn dg-btn-quiet" data-reset3d>Reset view</button><span class="dg-3d-hint">Drag to turn</span></div></div>`
    : "";
  const sceneAttr = v3?.scene ? ` data-scene="${esc(JSON.stringify(v3.scene))}"` : "";
  return [
    `<figure class="dg dg-${spec.family}${responsive}" data-dg="${esc(spec.id)}" data-family="${spec.family}"${parts.attrs ? ` ${parts.attrs}` : ""}${sceneAttr}${style}>`,
    `<figcaption class="dg-head"><span class="dg-title">${esc(spec.title)}</span><span class="dg-kind">${esc(parts.kind)}${v3 ? `<span class="dg-3d-tag" title="Has a 3D view: press 3D">3D</span>` : ""}</span></figcaption>`,
    parts.controls || toggle3d ? `<div class="dg-controls">${parts.controls ?? ""}${toggle3d}</div>` : "",
    `<div class="dg-canvas">${parts.canvas}${host3d}</div>`,
    parts.caption !== undefined ? `<p class="dg-cap" aria-live="polite">${esc(parts.caption)}</p>` : "",
    parts.after ?? "",
    `<details class="dg-text"><summary>Text version</summary><ol>${parts.text.map((t) => `<li>${esc(t)}</li>`).join("")}</ol></details>`,
    `</figure>`,
  ].join("");
}

/** A group of toggle buttons; `attrs` is pre-escaped attribute text per button. */
export function buttonGroup(
  label: string,
  buttons: { text: string; pressed: boolean; attrs: string }[],
): string {
  return (
    `<div class="dg-group" role="group" aria-label="${esc(label)}"><span class="dg-glabel">${esc(label)}</span>` +
    buttons
      .map((b) => `<button type="button" class="dg-btn" aria-pressed="${b.pressed}" ${b.attrs}>${esc(b.text)}</button>`)
      .join("") +
    `</div>`
  );
}

/** Arrow-head markers for one figure (off + on), ids scoped to the figure. */
export function markers(uid: string): string {
  const m = (id: string, cls: string) =>
    `<marker id="${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0L10 5L0 10z" class="${cls}"/></marker>`;
  return `<defs>${m(`${uid}-a`, "dg-ah")}${m(`${uid}-a-on`, "dg-ah dg-ah-on")}</defs>`;
}
