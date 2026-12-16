/**
 * Spec types for hand-tailored diagram components (spec §3.2) and the
 * structural checks every spec must pass (spec §7, "Schema").
 *
 * A spec either REPLACES one Mermaid block (`source.kind === "mermaid"`,
 * matched by hash) or ADDS a new figure at a section heading
 * (`source.kind === "new"`). Families are added as topics first need them.
 */

import type { Algorithm } from "./sim/arena";
import type { ScalingModel } from "./sim/scaling";
import { textWidth } from "./text";

export type Family = "flow" | "ladder" | "nines" | "saturation" | "sequence" | "state" | "sim";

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

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A box side for edge ports: top, right, bottom, left. */
export type Side = "t" | "r" | "b" | "l";

export interface FlowNode extends Box {
  id: string;
  /** Small mono label above the title, e.g. "1 · R". */
  eyebrow?: string;
  /** One to three lines; the first is the title, the rest mono detail. */
  lines: string[];
  /** box (default), store (data store), decision (a question), pill (a start or end point: box corners, centred text). */
  shape?: "box" | "store" | "decision" | "pill";
  /** Semantic accent: ok (correct), bad (failure), warn (caution). */
  tone?: "ok" | "bad" | "warn";
}

/** Routing hints for an auto-routed edge (used when `d` is omitted). */
export interface EdgeRoute {
  /** Hand-routed SVG path data; when omitted the edge is routed orthogonally between the boxes. */
  d?: string;
  fromSide?: Side;
  toSide?: Side;
  /** Port position along the side, 0..1 (default 0.5). */
  ff?: number;
  tf?: number;
  lx?: number;
  ly?: number;
  /** Text anchor of a hand-placed label (default middle). */
  lanchor?: "start" | "middle" | "end";
  /** Run a hand-placed label up a vertical line (for side gutters). */
  lrot?: boolean;
}

export interface FlowEdge extends EdgeRoute {
  from: string;
  to: string;
  label?: string;
  dashed?: boolean;
}

/** A labelled container drawn behind its nodes (Mermaid subgraph). */
export interface FlowGroup extends Box {
  id: string;
  label: string;
}

export interface FlowMode {
  id: string;
  label: string;
  /** Visual group for the control row, e.g. "Walk" or "Level". */
  group?: string;
  /** Node ids lit in this mode. */
  on: string[];
  /** Edge indices lit in this mode; default: every edge whose two ends are lit. */
  edges?: number[];
  /** D3 teaching copy: one or two sentences supported by the topic's prose. */
  caption: string;
}

/**
 * A second, hand-placed layout for narrow figures (phones): node boxes by id,
 * optional group boxes, and optional per-edge routing (same order as `edges`;
 * omitted or null entries are auto-routed). Shown instead of the wide layout
 * when the figure is ≤ 600 px wide (CSS container query, CONTRACT §17).
 */
export interface FlowNarrow {
  w: number;
  h: number;
  nodes: Record<string, Box>;
  groups?: FlowGroup[];
  edges?: (EdgeRoute | null)[];
}

/**
 * Optional WebGL globe view of a flow (spec §3.4, D7): each node that has a
 * site gets a lat/lon; each mode lists the legs to trace. The 2D flow stays
 * the poster, the fallback and the source of the text version.
 */
export interface GlobeScene {
  family: "globe";
  sites: Record<
    string,
    {
      lat: number;
      lon: number;
      label: string;
      eyebrow: string;
      illustrative?: boolean;
      /** Label anchor relative to the marker (CSS2DObject.center): [0.5, 0.5] centres it; [-0.05, 0.5] puts it right of the point. */
      anchor?: [number, number];
    }
  >;
  /** Legs per mode id, as [from, to] node ids. */
  legs: Record<string, [string, string][]>;
  /** Legs drawn as failing (red) per mode id. */
  failing?: Record<string, [string, string][]>;
}

export interface FlowSpec extends Base {
  family: "flow";
  view3d?: GlobeScene;
  w: number;
  h: number;
  nodes: FlowNode[];
  edges: FlowEdge[];
  groups?: FlowGroup[];
  /**
   * Phone layout: hand-placed boxes, or "stack" to stack the nodes in array
   * order (for chains; skip edges use side gutters).
   */
  narrow?: FlowNarrow | "stack";
  modes: FlowMode[];
  /** Mode shown in the static figure (defaults to the first). */
  initial?: string;
  /** Text version, one item per line; generated from nodes when omitted. */
  text?: string[];
}

/* ------------------------------------------------------------ sequence */

export interface SeqParticipant {
  id: string;
  label: string;
  /** Optional second header line (mono). */
  detail?: string;
}

export type SeqStep =
  | {
      kind?: "msg";
      from: string;
      to: string;
      label: string;
      /** A response (dashed line). */
      reply?: boolean;
      /** The message fails or times out (ends in a cross). */
      lost?: boolean;
      /** Step narration; defaults to the label. */
      caption?: string;
    }
  | { kind: "self"; at: string; label: string; caption?: string }
  | { kind: "note"; over: string[]; text: string; tone?: "warn" | "bad" | "ok"; caption?: string };

/** An alt/else-style frame around a run of steps (inclusive indices). */
export interface SeqFrame {
  label: string;
  from: number;
  to: number;
}

export interface SequenceSpec extends Base {
  family: "sequence";
  participants: SeqParticipant[];
  steps: SeqStep[];
  frames?: SeqFrame[];
  /** Caption for the whole exchange (static figure and "All steps"). */
  intro: string;
  text?: string[];
}

/* --------------------------------------------------------------- state */

export interface StateNode extends Box {
  id: string;
  label: string;
  detail?: string;
  tone?: "ok" | "bad" | "warn";
  /** What being in this state means, from the prose. */
  caption: string;
}

export interface StateTransition extends EdgeRoute {
  from: string;
  to: string;
  /** The event that fires this transition (button text and edge label). */
  event: string;
  caption?: string;
}

export interface StateSpec extends Base {
  family: "state";
  w: number;
  h: number;
  states: StateNode[];
  start: string;
  transitions: StateTransition[];
  narrow?: { w: number; h: number; nodes: Record<string, Box>; transitions?: (EdgeRoute | null)[] };
  intro: string;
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

/* ---------------------------------------------------------------- sims */
/*
 * Simulations (spec §3.3 "sim", CONTRACT §17.4): one bespoke module per
 * concept, with the same build-time render + client enhance contract as the
 * other families. `sim` names the module.
 */

interface SimBase extends Base {
  family: "sim";
  /** Shown under the figure: what is illustrative and where the numbers come from. */
  note: string;
}

export interface ScalingSim extends SimBase {
  sim: "scaling";
  maxN: number;
  n0: number;
  yMax: number;
  models: { id: string; label: string; model: ScalingModel; caption: string }[];
  initial: string;
  /** Required capacity line, e.g. 61.5 server-equivalents. */
  target: { value: number; label: string };
  /** Planning rate per server-equivalent, e.g. 1,300 QPS. */
  perEquivalent: number;
}

export interface RingSim extends SimBase {
  sim: "ring";
  size: number;
  nodes: { id: string; pos: number }[];
  /** Keys on the ring; `label` keys are the section's worked examples. */
  keys: { pos: number; label?: boolean }[];
  /** The backend the "remove" control takes away. */
  remove: string;
  /** Virtual nodes per backend in the vnode view (illustrative placement). */
  vnodes: number;
  /** hash % N example: key, old and new divisor, and the key range counted. */
  modulo: { key: number; from: number; to: number; keys: number };
  captions: { base: string; removed: string; vnodes: string; vnodesRemoved: string; modulo: string };
}

export interface MaglevSim extends SimBase {
  sim: "maglev";
  backends: string[];
  /** Table size (prime). */
  m: number;
  remove: string;
  /** Slot the example flow X hashes to. */
  flowSlot: number;
  captions: { base: string; removed: string };
}

export interface CapacitySim extends SimBase {
  sim: "capacity";
  presets: { id: string; label: string; peak: number; perServer: number; target: number; spares: number; caption: string }[];
  little: { id: string; label: string; rps: number; latencyMs: number; limit: number; caption: string }[];
}

export interface OverloadSim extends SimBase {
  sim: "overload";
  capacity: number;
  arrivals: number;
  /** Seconds until new instances are ready. */
  warmup: number;
  captions: { accept: string; shed: string };
}

export interface BucketSim extends SimBase {
  sim: "bucket";
  size: number;
  rate: number;
  burst0: number;
  maxBurst: number;
  caption: string;
}

export interface ArenaSim extends SimBase {
  sim: "arena";
  /** WebGL bars: backends × recent ticks of in-flight work (spec §3.4 "bars"). */
  view3d?: { family: "bars" };
  algorithms: { id: Algorithm; label: string; caption: string }[];
  initial: Algorithm;
}

export type SimSpec = ScalingSim | RingSim | MaglevSim | CapacitySim | OverloadSim | BucketSim | ArenaSim;

export type DiagramSpec = FlowSpec | LadderSpec | NinesSpec | SaturationSpec | SequenceSpec | StateSpec | SimSpec;

/* -------------------------------------------------------------- checks */


const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n);
const boxOk = (b: Box | undefined) => !!b && [b.x, b.y, b.w, b.h].every(finite) && b.w > 0 && b.h > 0;
/** Horizontal room for a node's text: 12 px left padding, 8 px right. */
const ROOM = 20;

function fitProblems(where: string, id: string, w: number, lines: string[], eyebrow?: string): string[] {
  const p: string[] = [];
  lines.forEach((l, i) => {
    const tw = textWidth(l, i === 0 ? "title" : "mono");
    if (tw > w - ROOM) p.push(`${where}: "${id}" line "${l}" needs ~${Math.ceil(tw + ROOM)} px, box is ${w}`);
  });
  if (eyebrow && textWidth(eyebrow, "label") > w - ROOM) p.push(`${where}: "${id}" eyebrow overruns its box`);
  return p;
}

function routeProblems(where: string, what: string, r: EdgeRoute | null | undefined): string[] {
  if (!r) return [];
  const p: string[] = [];
  for (const f of [r.ff, r.tf]) if (f !== undefined && !(f >= 0 && f <= 1)) p.push(`${where}: ${what} port fraction must be in [0, 1]`);
  if (r.d !== undefined && !/^M[\d\s.,MLHVQCZ-]+$/i.test(r.d)) p.push(`${where}: ${what} has unsafe path data`);
  return p;
}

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
        if (!boxOk(n)) p.push(`${where}: node "${n.id}" has a bad box`);
        if (!n.lines.length || n.lines.length > 3) p.push(`${where}: node "${n.id}" needs 1 to 3 lines`);
        p.push(...fitProblems(where, n.id, n.w, n.lines, n.eyebrow));
      }
      spec.edges.forEach((e, i) => {
        if (!ids.has(e.from) || !ids.has(e.to)) p.push(`${where}: edge ${e.from}→${e.to} references a missing node`);
        p.push(...routeProblems(where, `edge ${i}`, e));
      });
      for (const g of spec.groups ?? []) if (!boxOk(g)) p.push(`${where}: group "${g.id}" has a bad box`);
      if (!spec.modes.length) p.push(`${where}: a flow needs at least one mode`);
      for (const m of spec.modes) {
        if (!m.caption.trim()) p.push(`${where}: mode "${m.id}" has no caption`);
        for (const id of m.on) if (!ids.has(id)) p.push(`${where}: mode "${m.id}" lights missing node "${id}"`);
        for (const i of m.edges ?? []) if (!(i >= 0 && i < spec.edges.length)) p.push(`${where}: mode "${m.id}" lights missing edge ${i}`);
      }
      if (spec.initial && !spec.modes.some((m) => m.id === spec.initial)) p.push(`${where}: initial mode "${spec.initial}" not found`);
      if (spec.view3d) {
        for (const id of Object.keys(spec.view3d.sites)) if (!ids.has(id)) p.push(`${where}: globe site "${id}" is not a node`);
        for (const [mode, legs] of Object.entries({ ...spec.view3d.legs, ...(spec.view3d.failing ?? {}) })) {
          if (!spec.modes.some((m) => m.id === mode)) p.push(`${where}: globe legs for unknown mode "${mode}"`);
          for (const [a, b] of legs) if (!spec.view3d.sites[a] || !spec.view3d.sites[b]) p.push(`${where}: globe leg ${a}→${b} needs two sites`);
        }
        for (const st of Object.values(spec.view3d.sites)) {
          if (!(Math.abs(st.lat) <= 90 && Math.abs(st.lon) <= 180)) p.push(`${where}: globe site "${st.label}" has a bad lat/lon`);
        }
      }
      const nw = spec.narrow;
      if (nw && nw !== "stack") {
        for (const id of ids) {
          const b = nw.nodes[id];
          if (!boxOk(b)) p.push(`${where}: narrow layout is missing a box for node "${id}"`);
          else {
            const n = spec.nodes.find((x) => x.id === id)!;
            p.push(...fitProblems(`${where} (narrow)`, id, b.w, n.lines, n.eyebrow));
          }
        }
        for (const id of Object.keys(nw.nodes)) if (!ids.has(id)) p.push(`${where}: narrow layout has unknown node "${id}"`);
        if (nw.edges && nw.edges.length !== spec.edges.length) p.push(`${where}: narrow layout needs one edge per edge`);
        (nw.edges ?? []).forEach((r, i) => p.push(...routeProblems(where, `narrow edge ${i}`, r)));
      }
      break;
    }
    case "sequence": {
      const ids = new Set(spec.participants.map((x) => x.id));
      if (ids.size !== spec.participants.length) p.push(`${where}: duplicate participant`);
      if (spec.participants.length < 2) p.push(`${where}: a sequence needs at least two participants`);
      if (!spec.steps.length) p.push(`${where}: a sequence needs steps`);
      if (!spec.intro?.trim()) p.push(`${where}: a sequence needs an intro caption`);
      spec.steps.forEach((st, i) => {
        const refs = st.kind === "self" ? [st.at] : st.kind === "note" ? st.over : [st.from, st.to];
        for (const r of refs) if (!ids.has(r)) p.push(`${where}: step ${i} references missing participant "${r}"`);
        if (st.kind === "note" && !(st.over.length >= 1 && st.over.length <= 2)) p.push(`${where}: note ${i} spans one or two participants`);
        if (st.kind !== "note" && st.kind !== "self" && st.from === st.to) p.push(`${where}: step ${i} sends to itself; use kind "self"`);
      });
      for (const f of spec.frames ?? []) {
        if (!(f.from >= 0 && f.to < spec.steps.length && f.from <= f.to)) p.push(`${where}: frame "${f.label}" has a bad step range`);
      }
      break;
    }
    case "state": {
      const ids = new Set<string>();
      for (const n of spec.states) {
        if (ids.has(n.id)) p.push(`${where}: duplicate state "${n.id}"`);
        ids.add(n.id);
        if (!boxOk(n)) p.push(`${where}: state "${n.id}" has a bad box`);
        if (!n.caption?.trim()) p.push(`${where}: state "${n.id}" has no caption`);
        p.push(...fitProblems(where, n.id, n.w, [n.label, ...(n.detail ? [n.detail] : [])]));
      }
      if (!ids.has(spec.start)) p.push(`${where}: start state "${spec.start}" not found`);
      spec.transitions.forEach((t, i) => {
        if (!ids.has(t.from) || !ids.has(t.to)) p.push(`${where}: transition ${t.from}→${t.to} references a missing state`);
        if (!t.event.trim()) p.push(`${where}: transition ${i} has no event`);
        p.push(...routeProblems(where, `transition ${i}`, t));
      });
      const nw = spec.narrow;
      if (nw) {
        for (const id of ids) if (!boxOk(nw.nodes[id])) p.push(`${where}: narrow layout is missing a box for state "${id}"`);
        if (nw.transitions && nw.transitions.length !== spec.transitions.length) p.push(`${where}: narrow layout needs one route per transition`);
      }
      if (!spec.intro?.trim()) p.push(`${where}: a state machine needs an intro caption`);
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
    case "sim": {
      if (!spec.note?.trim()) p.push(`${where}: a simulation needs a note`);
      const caps = (xs: { caption: string }[]) => xs.forEach((x, i) => !x.caption?.trim() && p.push(`${where}: item ${i} has no caption`));
      switch (spec.sim) {
        case "scaling":
          if (!spec.models.some((m) => m.id === spec.initial)) p.push(`${where}: initial model not found`);
          if (!(spec.n0 >= 1 && spec.n0 <= spec.maxN)) p.push(`${where}: n0 out of range`);
          caps(spec.models);
          break;
        case "ring":
          if (!spec.nodes.some((n) => n.id === spec.remove)) p.push(`${where}: remove target not found`);
          for (const x of [...spec.nodes.map((n) => n.pos), ...spec.keys.map((k) => k.pos)]) {
            if (!(x >= 0 && x < spec.size)) p.push(`${where}: ring position ${x} out of range`);
          }
          break;
        case "maglev":
          if (!spec.backends.includes(spec.remove)) p.push(`${where}: remove target not found`);
          if (!(spec.flowSlot >= 0 && spec.flowSlot < spec.m)) p.push(`${where}: flow slot out of range`);
          break;
        case "capacity":
          caps(spec.presets);
          caps(spec.little);
          break;
        case "arena":
          if (!spec.algorithms.some((a) => a.id === spec.initial)) p.push(`${where}: initial algorithm not found`);
          caps(spec.algorithms);
          break;
        case "overload":
        case "bucket":
          break;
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
