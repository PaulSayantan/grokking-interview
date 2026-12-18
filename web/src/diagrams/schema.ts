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
  /** Latency in nanoseconds (drives the log-scale bar); the low end when `nsMax` is set. */
  ns: number;
  /** High end of a range ("~16–100 µs"), drawn as a lighter segment past `ns`. */
  nsMax?: number;
  /** Value as the source prints it, e.g. "150,000 ns (150 µs)" shortened to "150 µs". */
  real: string;
  /** The source's human-scale column (× 10^9), e.g. "about 1.7 days". Omit when the source has none. */
  human?: string;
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
  budget?: { ns: number; label: string };
  compares: LadderCompare[];
  /** Caption shown with the human-scale view; the view toggle appears only when rows have `human`. */
  humanCaption?: string;
  /** Right end of the log scale in ns (default 2e8). */
  maxNs?: number;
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

/* ------------------------------------------------- topic 3: caching sims */

/** Average latency = h × L_hit + (1 − h) × L_miss, with presets from the prose. */
export interface HitRatioSim extends SimBase {
  sim: "hitratio";
  /** Preset hit ratio (fraction), hit and miss latency in ms; the first is the static state. */
  presets: { id: string; label: string; h: number; hitMs: number; missMs: number; caption: string }[];
}

/** Which entry a policy evicts, and a one-time scan replayed against each policy. */
export interface EvictionSim extends SimBase {
  sim: "eviction";
  /** The prose's three-entry cache: what each entry's history looks like. */
  entries: { id: string; inserted: string; lastUsed: string; uses: string }[];
  /** Victim per policy, as the prose states it, with a one-line reason. */
  victims: { policy: "fifo" | "lru" | "lfu"; label: string; victim: string; caption: string }[];
  /** Replay: a capacity, a hot set read `rounds` times, then a scan of `scan` new keys, then the hot set `after` times. */
  replay: { capacity: number; hot: string[]; rounds: number; scan: number; after: number };
}

export type StampedeMode = "none" | "singleflight" | "lock" | "swr" | "xfetch";

/** Requests that arrive while one popular key is rebuilt, and who loads, waits or reuses a copy. */
export interface StampedeSim extends SimBase {
  sim: "stampede";
  rate: number;
  rebuildMs: number;
  /** Independent processes for local single-flight. */
  processes: number;
  modes: { id: StampedeMode; label: string; caption: string }[];
  initial: StampedeMode;
}

/** One hot key against one owner's capacity; key splitting and L1 caching. */
export interface HotKeySim extends SimBase {
  sim: "hotkey";
  keyRate: number;
  nodeCapacity: number;
  copies0: number;
  maxCopies: number;
  servers: number;
  l1TtlS: number;
  modes: { id: "owner" | "split" | "l1"; label: string; caption: string }[];
}

/** A response's age through the cache chain against each cache's freshness lifetime. */
export interface FreshnessSim extends SimBase {
  sim: "freshness";
  header: string;
  lanes: { id: string; label: string; directive: string; freshS: number }[];
  /** Optional stale-while-revalidate grace (seconds), labelled illustrative in the note. */
  swrS: number;
  maxAge: number;
  age0: number;
  captions: { fresh: string; stale: string; swr: string };
}

/** Keys written together with one TTL expire together; jitter spreads them. */
export interface JitterSim extends SimBase {
  sim: "jitter";
  keys: number;
  maxTtlS: number;
  jitter0: number;
  maxJitter: number;
  caption: string;
}

/* Topic 4 (databases-sql-nosql-sharding-replication) simulations. */

/** Leaderless quorum: N fixed replicas, W and R choices, and a sloppy write on a substitute. */
export interface QuorumSim extends SimBase {
  sim: "quorum";
  /** The fixed replica set, e.g. A, B, C (N = its length). */
  replicas: string[];
  /** A reachable node outside the replica set. */
  substitute: string;
  w0: number;
  r0: number;
  /** What the record holds before and after the write, e.g. V1 created / V2 paid. */
  before: string;
  after: string;
  record: string;
  /** Captions for: the sets overlap, they miss, and a sloppy write. */
  captions: { overlap: string; miss: string; sloppy: string };
}

export type IsolationVerdict = "allowed" | "prevented" | "depends";

/** Isolation levels against the named anomalies, with each anomaly's concrete sequence. */
export interface IsolationSim extends SimBase {
  sim: "isolation";
  anomalies: { id: string; label: string; definition: string; steps: string[] }[];
  /** One row per level; `cells` and `verdicts` follow `anomalies` order. */
  levels: { id: string; label: string; caption: string; cells: string[]; verdicts: IsolationVerdict[] }[];
  initialLevel: string;
  initialAnomaly: string;
}

/** One logical counter split over N physical keys, against a per-key write limit. */
export interface WriteShardSim extends SimBase {
  sim: "writeshard";
  rate: number;
  limit: number;
  /** Key prefix, e.g. "sale" for sale#0 … sale#N−1. */
  key: string;
  keys0: number;
  maxKeys: number;
  captions: { ok: string; edge: string; over: string };
}

/** B+tree depth from row count and entries per page. */
export interface BtreeSim extends SimBase {
  sim: "btree";
  /** Row counts the slider steps through, and the initial index. */
  rows: number[];
  rowsI0: number;
  /** Entries per page choices (illustrative). */
  fanouts: number[];
  fanout0: number;
  caption: string;
}

/** Page-write amplification = page size / changed bytes. */
export interface PageWriteSim extends SimBase {
  sim: "pagewrite";
  pageBytes: number;
  pageLabel: string;
  presets: { id: string; label: string; bytes: number; caption: string }[];
}

/** N+1 sequential queries versus one query plus one batched query. */
export interface NPlusOneSim extends SimBase {
  sim: "nplusone";
  orders0: number;
  maxOrders: number;
  rttMs0: number;
  caption: string;
}

/** Acknowledgement policies for one write on a leader with two followers. */
export interface ReplagSim extends SimBase {
  sim: "replag";
  /** Leader first, then followers. */
  replicas: string[];
  /** The write's log position and the one before it, e.g. P17 / P16. */
  position: string;
  prior: string;
  /** What a reader sees with and without the write, e.g. paid / created. */
  seenNew: string;
  seenOld: string;
  /** The follower a later read uses. */
  readFrom: string;
  failMs: number;
  caption: string;
  policies: { id: string; label: string; waits: string; has: string[]; read: string; fail: string }[];
  initialPolicy: string;
}

/** Fan-out on write versus storing a post once for read-time retrieval. */
export interface FanoutSim extends SimBase {
  sim: "fanout";
  /** Follower counts the slider steps through, and the initial index. */
  followers: number[];
  followersI0: number;
  modes: { id: "push" | "pull"; label: string; caption: string }[];
}

/** TrueTime commit-wait: an uncertainty interval and a chosen commit timestamp. */
export interface TrueTimeSim extends SimBase {
  sim: "truetime";
  /** First clock reading and interval half-width (ms), e.g. 105 ± 5 → 100–110. */
  t0: number;
  eps0: number;
  maxEps: number;
  /** Last clock reading the slider reaches. */
  maxT: number;
  captions: { wait: string; safe: string };
}

/* Topic 5 (cap-theorem-and-consistency) simulations. */

/** Majority and failure tolerance for N voters, and which side of a split can decide. */
export interface MajoritySim extends SimBase {
  sim: "majority";
  minN: number;
  maxN: number;
  presets: { id: string; label: string; n: number; side: number; caption: string }[];
}

/** G-Counter merge versus max-of-totals, and a PN-Counter with optional escrow. */
export interface CounterSim extends SimBase {
  sim: "gcounter";
  regions: [string, string];
  likes0: [number, number];
  maxLikes: number;
  seats: number;
  sold0: [number, number];
  /** Region A's allocation under escrow (B gets the rest); illustrative. */
  escrowA: number;
  captions: { merge: string; naive: string; repeat: string; pn: string; escrow: string };
}

/** Compare two vector clocks. */
export interface VClockSim extends SimBase {
  sim: "vclock";
  writers: string[];
  max: number;
  presets: { id: string; label: string; a: number[]; b: number[]; caption: string }[];
  /** One caption per relation: equal, dominates, dominated, concurrent. */
  captions: { equal: string; dominates: string; dominated: string; concurrent: string };
}

export type ConsistencyLevel = "ONE" | "TWO" | "QUORUM" | "ALL" | "LOCAL_ONE" | "LOCAL_QUORUM" | "EACH_QUORUM";

/** Cassandra-style consistency levels for a write and a later read. */
export interface ClSim extends SimBase {
  sim: "cl";
  topologies: {
    id: string;
    label: string;
    replicas: { id: string; dc: string }[];
    /** Where the write is coordinated, and where the read may be. */
    writeDc: string;
    readDcs: string[];
    caption: string;
  }[];
  writeLevels: ConsistencyLevel[];
  readLevels: ConsistencyLevel[];
  write0: ConsistencyLevel;
  read0: ConsistencyLevel;
  topology0: string;
  captions: { overlap: string; miss: string };
}

/** The new-old inversion: an in-flight write, reader X, then reader Y. */
export interface InversionSim extends SimBase {
  sim: "inversion";
  /** One caption per step (start, write reaches R1, X returns, Y returns), without and with X's write-back. */
  steps: { label: string; plain: string; repair: string }[];
  verdicts: { inversion: string; repaired: string };
}

/** Merkle-tree comparison of two replicas over key ranges. */
export interface MerkleSim extends SimBase {
  sim: "merkle";
  leaves: number;
  diff0: number[];
  captions: { same: string; diff: string };
}

/** Session guarantees across a fresh and a lagging replica. */
export interface SessionSim extends SimBase {
  sim: "session";
  /** Primary, then replicas, each with the log position it has applied. */
  replicas: { id: string; label: string; applied: number }[];
  guarantees: {
    id: string;
    label: string;
    caption: string;
    routes: { id: string; label: string; target: string; returns: string; ok: boolean; text: string }[];
  }[];
}

/* Topic 6 (message-queues-and-async) simulations. */

/** Consumer-group assignment and lag over time; optional partition-lag 3D view. */
export interface GroupSim extends SimBase {
  sim: "group";
  partitions: number;
  /** Records per second arriving across the topic. */
  arrival: number;
  /** Records per second one member completes. */
  perMember: number;
  maxMembers: number;
  /** Length of the run, seconds. */
  seconds: number;
  /** Second shown in the static figure. */
  t0: number;
  presets: { id: string; label: string; members: number; backlog: number; caption: string }[];
  view3d?: { family: "lag" };
}

/** Retry amplification across layers, and retry load against a budget and capacity. */
export interface RetryAmpSim extends SimBase {
  sim: "retryamp";
  layers0: number;
  attempts0: number;
  failure0: number;
  originals0: number;
  budget: number;
  capacity: number;
  captions: { layers: string; load: string; budget: string; capacity: string };
}

/** Back-of-envelope stream sizing; each input steps through the listed values. */
export interface MqCapSim extends SimBase {
  sim: "mqcap";
  users: number[];
  eventsPerUser: number[];
  bytes: number[];
  peak: number[];
  /** Index of the default value in each list above. */
  i0: { users: number; eventsPerUser: number; bytes: number; peak: number };
  partitionMBs: number;
  days: number;
  copies: number;
  perConsumer: number;
  caption: string;
}

/** Event-time tumbling window with a watermark that lags the largest event time seen. */
export interface WindowsSim extends SimBase {
  sim: "windows";
  /** Window length, seconds from 12:00:00. */
  size: number;
  clicks: { id: string; event: number; arrival: number }[];
  /** The click the section follows (12:04:50 arriving 12:05:20). */
  focus: string;
  delays: number[];
  delay0: number;
  captions: { ontime: string; late: string; pending: string };
}

/** Acknowledge-first versus commit-first, and the SQS visibility timeout. */
export interface AckSim extends SimBase {
  sim: "ack";
  orders: { id: "ack-first" | "commit-first" | "idempotent"; label: string; caption: string }[];
  timeout0: number;
  job0: number;
  maxJob: number;
  captions: { overlap: string; fits: string; extend: string };
}

/** Repartitioning moves keys; salting splits a hot key. */
export interface RemapSim extends SimBase {
  sim: "remap";
  key0: number;
  counts: number[];
  from0: number;
  to0: number;
  hotRate: number;
  salts0: number;
  maxSalts: number;
  captions: { remap: string; hot: string };
}

/** One member leaves a consumer group: what each protocol revokes and moves; plus the poll-interval check. */
export interface RebalanceSim extends SimBase {
  sim: "rebalance";
  partitions: number;
  members: number;
  protocols: { id: "eager" | "cooperative" | "static-return" | "static-dead" | "kip848"; label: string; caption: string }[];
  poll: { records0: number; ms0: number; limitS: number; maxRecords: number };
  captions: { over: string; fits: string };
}

/** Little's Law, M/M/1 wait against utilization, and backlog drain time. */
export interface QueueSim extends SimBase {
  sim: "queue";
  little: { throughput: number; seconds: number };
  mm1: { mu: number; rho0: number };
  backlog: { size: number; completion: number; arrival: number };
  captions: { little: string; wait: string; drain: string; never: string };
}

export type SimSpec =
  | ScalingSim
  | RingSim
  | MaglevSim
  | CapacitySim
  | OverloadSim
  | BucketSim
  | ArenaSim
  | HitRatioSim
  | EvictionSim
  | StampedeSim
  | HotKeySim
  | FreshnessSim
  | JitterSim
  | QuorumSim
  | IsolationSim
  | WriteShardSim
  | BtreeSim
  | PageWriteSim
  | NPlusOneSim
  | ReplagSim
  | FanoutSim
  | TrueTimeSim
  | MajoritySim
  | CounterSim
  | VClockSim
  | ClSim
  | InversionSim
  | MerkleSim
  | SessionSim
  | GroupSim
  | RetryAmpSim
  | MqCapSim
  | WindowsSim
  | AckSim
  | RemapSim
  | RebalanceSim
  | QueueSim;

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
      for (const r of spec.rows) if (r.nsMax !== undefined && !(r.nsMax > r.ns)) p.push(`${where}: row "${r.op}" nsMax must exceed ns`);
      if (spec.budget && !(finite(spec.budget.ns) && spec.budget.ns > 0)) p.push(`${where}: budget needs ns > 0`);
      const humans = spec.rows.filter((r) => r.human).length;
      if (humans && (humans !== spec.rows.length || !spec.humanCaption)) p.push(`${where}: a human-scale view needs every row's human value and a humanCaption`);
      if (spec.maxNs !== undefined && !spec.rows.every((r) => (r.nsMax ?? r.ns) <= spec.maxNs!)) p.push(`${where}: a row runs past maxNs`);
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
        case "hitratio":
          if (!spec.presets.length) p.push(`${where}: a hit-ratio sim needs presets`);
          for (const x of spec.presets) if (!(x.h >= 0 && x.h <= 1 && x.hitMs > 0 && x.missMs >= x.hitMs)) p.push(`${where}: bad preset ${x.id}`);
          caps(spec.presets);
          break;
        case "eviction": {
          const ids = new Set(spec.entries.map((e) => e.id));
          for (const v of spec.victims) if (!ids.has(v.victim)) p.push(`${where}: victim ${v.victim} is not an entry`);
          caps(spec.victims);
          if (!(spec.replay.capacity >= 1 && spec.replay.hot.length <= spec.replay.capacity)) p.push(`${where}: the hot set must fit the cache`);
          break;
        }
        case "stampede":
          if (!spec.modes.some((m) => m.id === spec.initial)) p.push(`${where}: initial mode not found`);
          if (!(spec.rate > 0 && spec.rebuildMs > 0 && spec.processes >= 1)) p.push(`${where}: bad stampede inputs`);
          caps(spec.modes);
          break;
        case "hotkey":
          if (!(spec.copies0 >= 1 && spec.copies0 <= spec.maxCopies)) p.push(`${where}: copies out of range`);
          caps(spec.modes);
          break;
        case "freshness":
          if (!(spec.age0 >= 0 && spec.age0 <= spec.maxAge)) p.push(`${where}: age out of range`);
          for (const l of spec.lanes) if (!(l.freshS > 0 && l.freshS <= spec.maxAge)) p.push(`${where}: lane ${l.id} lifetime out of range`);
          break;
        case "jitter":
          if (!(spec.jitter0 >= 0 && spec.jitter0 <= spec.maxJitter && spec.maxJitter < spec.maxTtlS)) p.push(`${where}: jitter out of range`);
          break;
        case "quorum": {
          const n = spec.replicas.length;
          if (!(n >= 1 && spec.w0 >= 1 && spec.w0 <= n && spec.r0 >= 1 && spec.r0 <= n)) p.push(`${where}: W and R must be within 1..N`);
          if (spec.replicas.includes(spec.substitute)) p.push(`${where}: the substitute must be outside the replica set`);
          if (!(spec.captions.overlap.trim() && spec.captions.miss.trim() && spec.captions.sloppy.trim())) p.push(`${where}: quorum captions missing`);
          break;
        }
        case "isolation": {
          const n = spec.anomalies.length;
          for (const l of spec.levels) if (l.cells.length !== n || l.verdicts.length !== n) p.push(`${where}: level ${l.id} needs one cell and verdict per anomaly`);
          if (!spec.levels.some((l) => l.id === spec.initialLevel)) p.push(`${where}: initial level not found`);
          if (!spec.anomalies.some((a) => a.id === spec.initialAnomaly)) p.push(`${where}: initial anomaly not found`);
          for (const a of spec.anomalies) if (!a.steps.length) p.push(`${where}: anomaly ${a.id} needs steps`);
          caps(spec.levels);
          break;
        }
        case "writeshard":
          if (!(spec.rate > 0 && spec.limit > 0 && spec.keys0 >= 1 && spec.keys0 <= spec.maxKeys)) p.push(`${where}: bad write-shard inputs`);
          break;
        case "btree":
          if (!spec.rows.every((r, i) => r > 0 && (i === 0 || r > spec.rows[i - 1]))) p.push(`${where}: rows must be ascending and > 0`);
          if (!(spec.rowsI0 >= 0 && spec.rowsI0 < spec.rows.length)) p.push(`${where}: rowsI0 out of range`);
          if (!(spec.fanouts.every((f) => f >= 2) && spec.fanouts.includes(spec.fanout0))) p.push(`${where}: bad fan-out choices`);
          break;
        case "pagewrite":
          for (const x of spec.presets) if (!(x.bytes > 0 && x.bytes <= spec.pageBytes)) p.push(`${where}: preset ${x.id} must fit the page`);
          caps(spec.presets);
          break;
        case "nplusone":
          if (!(spec.orders0 >= 1 && spec.orders0 <= spec.maxOrders && spec.rttMs0 > 0)) p.push(`${where}: bad N+1 inputs`);
          break;
        case "replag":
          if (!spec.replicas.includes(spec.readFrom)) p.push(`${where}: readFrom must be a replica`);
          if (!spec.policies.some((x) => x.id === spec.initialPolicy)) p.push(`${where}: initial policy not found`);
          for (const x of spec.policies) {
            if (!x.has.every((id) => spec.replicas.includes(id))) p.push(`${where}: policy ${x.id} names an unknown replica`);
            if (!(x.waits.trim() && x.read.trim() && x.fail.trim())) p.push(`${where}: policy ${x.id} needs waits, read and fail text`);
          }
          break;
        case "fanout":
          if (!spec.followers.every((f, i) => f >= 1 && (i === 0 || f > spec.followers[i - 1]))) p.push(`${where}: followers must be ascending and >= 1`);
          if (!(spec.followersI0 >= 0 && spec.followersI0 < spec.followers.length)) p.push(`${where}: followersI0 out of range`);
          caps(spec.modes);
          break;
        case "truetime":
          if (!(spec.eps0 >= 1 && spec.eps0 <= spec.maxEps && spec.t0 < spec.maxT)) p.push(`${where}: bad TrueTime inputs`);
          if (!(spec.captions.wait.trim() && spec.captions.safe.trim())) p.push(`${where}: TrueTime captions missing`);
          break;
        case "majority":
          if (!(spec.minN >= 2 && spec.minN <= spec.maxN && spec.presets.length)) p.push(`${where}: bad majority range`);
          for (const q of spec.presets) if (!(q.n >= spec.minN && q.n <= spec.maxN && q.side >= 1 && q.side < q.n)) p.push(`${where}: preset ${q.id} out of range`);
          caps(spec.presets);
          break;
        case "gcounter":
          if (!(spec.likes0.every((x) => x >= 0 && x <= spec.maxLikes) && spec.sold0.every((x) => x >= 0 && x <= spec.seats))) p.push(`${where}: counter inputs out of range`);
          if (!(spec.escrowA > 0 && spec.escrowA < spec.seats)) p.push(`${where}: escrow allocation must split the seats`);
          if (!Object.values(spec.captions).every((c) => c.trim())) p.push(`${where}: counter captions missing`);
          break;
        case "vclock":
          if (!spec.presets.length) p.push(`${where}: vclock needs a preset`);
          for (const q of spec.presets)
            if (!(q.a.length === spec.writers.length && q.b.length === spec.writers.length && [...q.a, ...q.b].every((x) => x >= 0 && x <= spec.max)))
              p.push(`${where}: preset ${q.id} does not match the writers`);
          caps(spec.presets);
          if (!Object.values(spec.captions).every((c) => c.trim())) p.push(`${where}: vclock captions missing`);
          break;
        case "cl": {
          if (!spec.topologies.some((t) => t.id === spec.topology0)) p.push(`${where}: topology0 not found`);
          if (!(spec.writeLevels.includes(spec.write0) && spec.readLevels.includes(spec.read0))) p.push(`${where}: initial levels not offered`);
          if (spec.topologies.length > 8 || spec.topologies.some((t) => t.replicas.length > 9)) p.push(`${where}: too many replicas to enumerate`);
          for (const t of spec.topologies) {
            const dcs = new Set(t.replicas.map((r) => r.dc));
            if (!(dcs.has(t.writeDc) && t.readDcs.length && t.readDcs.every((d) => dcs.has(d)))) p.push(`${where}: topology ${t.id} names an unknown data center`);
          }
          caps(spec.topologies);
          if (!(spec.captions.overlap.trim() && spec.captions.miss.trim())) p.push(`${where}: cl captions missing`);
          break;
        }
        case "inversion":
          if (spec.steps.length !== 4) p.push(`${where}: inversion needs four steps`);
          if (spec.steps.some((s) => !(s.label.trim() && s.plain.trim() && s.repair.trim()))) p.push(`${where}: inversion step text missing`);
          if (!(spec.verdicts.inversion.trim() && spec.verdicts.repaired.trim())) p.push(`${where}: inversion verdicts missing`);
          break;
        case "merkle":
          if (!(spec.leaves >= 2 && spec.leaves <= 16 && (spec.leaves & (spec.leaves - 1)) === 0)) p.push(`${where}: leaves must be a power of two up to 16`);
          if (!spec.diff0.every((i) => i >= 0 && i < spec.leaves)) p.push(`${where}: diff0 out of range`);
          if (!(spec.captions.same.trim() && spec.captions.diff.trim())) p.push(`${where}: merkle captions missing`);
          break;
        case "session": {
          const ids = new Set(spec.replicas.map((r) => r.id));
          if (!spec.guarantees.length) p.push(`${where}: session needs a guarantee`);
          for (const g of spec.guarantees) {
            if (!g.routes.length) p.push(`${where}: guarantee ${g.id} has no routes`);
            for (const r of g.routes) if (!ids.has(r.target)) p.push(`${where}: route ${g.id}:${r.id} targets an unknown replica`);
          }
          caps(spec.guarantees);
          break;
        }
        case "group":
          if (!(spec.partitions >= 1 && spec.partitions <= 32 && spec.maxMembers >= 1 && spec.maxMembers <= 24 && spec.seconds >= 1 && spec.seconds <= 600))
            p.push(`${where}: bad consumer-group size`);
          if (!(spec.arrival > 0 && spec.perMember > 0 && spec.t0 >= 0 && spec.t0 <= spec.seconds)) p.push(`${where}: bad consumer-group rates`);
          for (const q of spec.presets) if (!(q.members >= 1 && q.members <= spec.maxMembers && q.backlog >= 0)) p.push(`${where}: preset ${q.id} out of range`);
          if (!spec.presets.length) p.push(`${where}: consumer group needs a preset`);
          caps(spec.presets);
          break;
        case "retryamp":
          if (!(spec.layers0 >= 1 && spec.layers0 <= 4 && spec.attempts0 >= 1 && spec.attempts0 <= 5)) p.push(`${where}: layers or attempts out of range`);
          if (!(spec.failure0 >= 0 && spec.failure0 <= 0.9 && spec.budget > 0 && spec.budget < 1 && spec.capacity > 0 && spec.originals0 > 0)) p.push(`${where}: bad retry load inputs`);
          if (!Object.values(spec.captions).every((c) => c.trim())) p.push(`${where}: retry captions missing`);
          break;
        case "mqcap": {
          const lists = [spec.users, spec.eventsPerUser, spec.bytes, spec.peak];
          const idx = [spec.i0.users, spec.i0.eventsPerUser, spec.i0.bytes, spec.i0.peak];
          if (lists.some((l, i) => !l.length || !(idx[i] >= 0 && idx[i] < l.length) || l.some((x) => !(x > 0)))) p.push(`${where}: bad capacity input lists`);
          if (!(spec.partitionMBs > 0 && spec.days > 0 && spec.copies >= 1 && spec.perConsumer > 0)) p.push(`${where}: bad capacity constants`);
          if (!spec.caption.trim()) p.push(`${where}: capacity caption missing`);
          break;
        }
        case "windows":
          if (!(spec.size > 0 && spec.clicks.some((c) => c.id === spec.focus) && spec.delays.includes(spec.delay0))) p.push(`${where}: bad window inputs`);
          if (spec.clicks.some((c) => !(c.arrival >= c.event))) p.push(`${where}: a click arrives before it happens`);
          if (!(spec.captions.ontime.trim() && spec.captions.late.trim() && spec.captions.pending.trim())) p.push(`${where}: window captions missing`);
          break;
        case "ack":
          if (!(spec.orders.length && spec.timeout0 >= 10 && spec.timeout0 <= spec.maxJob && spec.job0 >= 5 && spec.job0 <= spec.maxJob)) p.push(`${where}: bad ack inputs`);
          caps(spec.orders);
          if (!(spec.captions.overlap.trim() && spec.captions.fits.trim() && spec.captions.extend.trim())) p.push(`${where}: ack captions missing`);
          break;
        case "remap":
          if (!(spec.counts.includes(spec.from0) && spec.counts.includes(spec.to0) && spec.key0 >= 0 && spec.key0 <= 99)) p.push(`${where}: bad remap inputs`);
          if (!(spec.salts0 >= 1 && spec.salts0 <= spec.maxSalts && spec.maxSalts <= 16 && spec.hotRate > 0)) p.push(`${where}: bad hot-key inputs`);
          if (!(spec.captions.remap.trim() && spec.captions.hot.trim())) p.push(`${where}: remap captions missing`);
          break;
        case "rebalance":
          if (!(spec.members >= 2 && spec.partitions >= spec.members && spec.partitions <= 64)) p.push(`${where}: bad rebalance group`);
          if (!(spec.poll.records0 >= 50 && spec.poll.records0 <= spec.poll.maxRecords && spec.poll.ms0 >= 100 && spec.poll.ms0 <= 1000 && spec.poll.limitS > 0))
            p.push(`${where}: bad poll inputs`);
          caps(spec.protocols);
          if (!(spec.captions.over.trim() && spec.captions.fits.trim())) p.push(`${where}: rebalance captions missing`);
          break;
        case "queue":
          if (!(spec.little.throughput > 0 && spec.little.seconds > 0 && spec.mm1.mu > 0 && spec.mm1.rho0 > 0 && spec.mm1.rho0 < 1)) p.push(`${where}: bad queue inputs`);
          if (!(spec.backlog.size > 0 && spec.backlog.completion > 0 && spec.backlog.arrival > 0)) p.push(`${where}: bad backlog inputs`);
          if (!Object.values(spec.captions).every((c) => c.trim())) p.push(`${where}: queue captions missing`);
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
