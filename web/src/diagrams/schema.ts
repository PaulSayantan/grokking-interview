/**
 * Spec types for hand-tailored diagram components (spec §3.2) and the
 * structural checks every spec must pass (spec §7, "Schema").
 *
 * A spec either REPLACES one Mermaid block (`source.kind === "mermaid"`,
 * matched by hash) or ADDS a new figure at a section heading
 * (`source.kind === "new"`). Families are added as topics first need them.
 */

export type Family = "flow" | "ladder" | "nines" | "saturation";

export interface MermaidSource {
  kind: "mermaid";
  /** `mermaidHash()` of the source block (16 hex chars). */
  hash: string;
  /** Text of the nearest `##`/`###` heading above the block (documentation + drift report). */
  heading: string;
}

export interface NewSource {
  kind: "new";
  /** Exact text of the `##`/`###` heading the figure belongs to. */
  heading: string;
  /** after-heading: after the heading's first paragraph; end-of-section: before the section's closing rule. */
  placement: "after-heading" | "end-of-section";
}

interface Base {
  /** `<topic>/<file-stem>` */
  id: string;
  topic: string;
  source: MermaidSource | NewSource;
  title: string;
}

/* ---------------------------------------------------------------- flow */

export interface FlowNode {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Small mono label above the title, e.g. "1 · R". */
  eyebrow?: string;
  /** One or two lines; the first is the title, the second a mono detail. */
  lines: string[];
}

export interface FlowEdge {
  from: string;
  to: string;
  /** SVG path data, hand-routed. */
  d: string;
  label?: string;
  lx?: number;
  ly?: number;
}

export interface FlowMode {
  id: string;
  label: string;
  /** Visual group for the control row, e.g. "Walk" or "Level". */
  group?: string;
  /** Node ids lit in this mode; an edge is lit when both its ends are. */
  on: string[];
  /** D3 teaching copy: one or two sentences supported by the topic's prose. */
  caption: string;
}

/**
 * A second, hand-placed layout for narrow figures (phones): node boxes by id
 * and one routed edge per `edges` entry, in the same order. Shown instead of
 * the wide layout when the figure is ≤ 600 px wide (CSS container query).
 */
export interface FlowNarrow {
  w: number;
  h: number;
  nodes: Record<string, { x: number; y: number; w: number; h: number }>;
  edges: { d: string; lx?: number; ly?: number }[];
}

export interface FlowSpec extends Base {
  family: "flow";
  w: number;
  h: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
  narrow?: FlowNarrow;
  modes: FlowMode[];
  /** Mode shown in the static figure (defaults to the first). */
  initial?: string;
  /** Text version, one item per line; generated from nodes when omitted. */
  text?: string[];
}

/* -------------------------------------------------------------- ladder */

export interface LadderRow {
  /** The source's operation name (used in the text version). */
  op: string;
  /** Optional shorter label for the canvas when `op` would overrun the bar area. */
  short?: string;
  /** Latency in nanoseconds (drives the log-scale bar). */
  ns: number;
  /** Value as the source prints it, e.g. "150,000 ns (150 µs)" shortened to "150 µs". */
  real: string;
  /** The source's human-scale column (× 10^9), e.g. "about 1.7 days". */
  human: string;
}

export interface LadderCompare {
  id: string;
  label: string;
  /** Row indices to highlight (one or two). */
  rows: number[];
  caption: string;
}

export interface LadderSpec extends Base {
  family: "ladder";
  rows: LadderRow[];
  /** A latency budget drawn as a vertical line, e.g. 200 ms p99. */
  budget: { ns: number; label: string };
  compares: LadderCompare[];
  /** Caption shown with the human-scale view. */
  humanCaption: string;
  note: string;
}

/* --------------------------------------------------------------- nines */

export interface NinesRow {
  /** Availability as a fraction, e.g. 0.999. */
  a: number;
  label: string;
  year: string;
  month: string;
  day: string;
}

export interface NinesExample {
  id: string;
  label: string;
  kind: "series" | "parallel";
  n: number;
  a: number;
  caption: string;
}

export interface NinesSpec extends Base {
  family: "nines";
  rows: NinesRow[];
  /** Row selected in the static figure. */
  initial: number;
  examples: NinesExample[];
  /** Choices offered for the composer's per-component availability. */
  choices: number[];
  note: string;
}

/* ---------------------------------------------------------- saturation */

export interface SaturationSpec extends Base {
  family: "saturation";
  /** Utilization points the source states, with their response-time multiplier. */
  markers: { rho: number; mult: number }[];
  /** Planning band as utilization fractions, e.g. [0.6, 0.7]. */
  band: [number, number];
  /** Utilization shown in the static figure. */
  initial: number;
  little: { throughput: number; latencyMs: number };
  captions: { curve: string; band: string; little: string };
}

export type DiagramSpec = FlowSpec | LadderSpec | NinesSpec | SaturationSpec;

/* -------------------------------------------------------------- checks */

const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n);

export function validateSpec(spec: DiagramSpec, folderTopic: string, fileStem: string): string[] {
  const p: string[] = [];
  const where = `${folderTopic}/${fileStem}`;
  if (spec.id !== where) p.push(`${where}: id "${spec.id}" must be "${where}"`);
  if (spec.topic !== folderTopic) p.push(`${where}: topic "${spec.topic}" must be "${folderTopic}"`);
  if (!spec.title?.trim()) p.push(`${where}: empty title`);
  if (!spec.source?.heading?.trim()) p.push(`${where}: source.heading is required`);
  if (spec.source?.kind === "mermaid" && !/^[0-9a-f]{16}$/.test(spec.source.hash)) {
    p.push(`${where}: source.hash must be 16 hex chars`);
  }
  // Replacements are numbered by their order in the topic ("01-…"); new figures are "new-…".
  const named = spec.source?.kind === "mermaid" ? /^\d\d-/.test(fileStem) : /^new-/.test(fileStem);
  if (!named) p.push(`${where}: replacement specs are named "NN-…", new figures "new-…"`);

  switch (spec.family) {
    case "flow": {
      const ids = new Set<string>();
      for (const n of spec.nodes) {
        if (ids.has(n.id)) p.push(`${where}: duplicate node "${n.id}"`);
        ids.add(n.id);
        if (![n.x, n.y, n.w, n.h].every(finite)) p.push(`${where}: node "${n.id}" has a non-finite box`);
        if (!n.lines.length) p.push(`${where}: node "${n.id}" has no label`);
      }
      for (const e of spec.edges) {
        if (!ids.has(e.from) || !ids.has(e.to)) p.push(`${where}: edge ${e.from}→${e.to} references a missing node`);
      }
      if (!spec.modes.length) p.push(`${where}: a flow needs at least one mode`);
      for (const m of spec.modes) {
        if (!m.caption.trim()) p.push(`${where}: mode "${m.id}" has no caption`);
        for (const id of m.on) if (!ids.has(id)) p.push(`${where}: mode "${m.id}" lights missing node "${id}"`);
      }
      if (spec.initial && !spec.modes.some((m) => m.id === spec.initial)) p.push(`${where}: initial mode "${spec.initial}" not found`);
      if (spec.narrow) {
        for (const id of ids) {
          const b = spec.narrow.nodes[id];
          if (!b || ![b.x, b.y, b.w, b.h].every(finite)) p.push(`${where}: narrow layout is missing a box for node "${id}"`);
        }
        for (const id of Object.keys(spec.narrow.nodes)) if (!ids.has(id)) p.push(`${where}: narrow layout has unknown node "${id}"`);
        if (spec.narrow.edges.length !== spec.edges.length) p.push(`${where}: narrow layout needs one edge per edge`);
      }
      break;
    }
    case "ladder": {
      if (!spec.rows.length) p.push(`${where}: a ladder needs rows`);
      for (const r of spec.rows) if (!(finite(r.ns) && r.ns > 0)) p.push(`${where}: row "${r.op}" needs ns > 0`);
      for (const c of spec.compares) {
        if (!c.caption.trim()) p.push(`${where}: compare "${c.id}" has no caption`);
        for (const i of c.rows) if (!(i >= 0 && i < spec.rows.length)) p.push(`${where}: compare "${c.id}" row ${i} out of range`);
      }
      if (!(finite(spec.budget.ns) && spec.budget.ns > 0)) p.push(`${where}: budget needs ns > 0`);
      break;
    }
    case "nines": {
      if (!spec.rows.length) p.push(`${where}: nines needs rows`);
      for (const r of spec.rows) if (!(r.a > 0 && r.a < 1)) p.push(`${where}: row "${r.label}" availability must be in (0, 1)`);
      if (!(spec.initial >= 0 && spec.initial < spec.rows.length)) p.push(`${where}: initial row out of range`);
      for (const x of spec.examples) {
        if (!(x.n >= 1 && Number.isInteger(x.n))) p.push(`${where}: example "${x.id}" needs an integer n ≥ 1`);
        if (!spec.choices.includes(x.a)) p.push(`${where}: example "${x.id}" availability must be one of the choices`);
        if (!x.caption.trim()) p.push(`${where}: example "${x.id}" has no caption`);
      }
      break;
    }
    case "saturation": {
      for (const m of spec.markers) if (!(m.rho > 0 && m.rho < 1 && finite(m.mult))) p.push(`${where}: bad marker`);
      if (!(spec.band[0] < spec.band[1])) p.push(`${where}: band must be [low, high]`);
      if (!(spec.initial >= 0 && spec.initial < 1)) p.push(`${where}: initial utilization must be in [0, 1)`);
      if (!(spec.little.throughput > 0 && spec.little.latencyMs > 0)) p.push(`${where}: Little's Law inputs must be > 0`);
      break;
    }
  }
  return p;
}
