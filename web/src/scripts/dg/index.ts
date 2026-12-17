/**
 * Simulation modules by `data-sim`, each a lazy chunk so pages without that
 * simulation never download it (spec §4 "Performance").
 */
type Init = (fig: HTMLElement) => void;

export const SIMS: Record<string, () => Promise<Init>> = {
  scaling: () => import("./scaling").then((m) => m.init),
  arena: () => import("./arena").then((m) => m.init),
  ring: () => import("./views").then((m) => m.initRing),
  maglev: () => import("./views").then((m) => m.initMaglev),
  capacity: () => import("./calc").then((m) => m.initCapacity),
  overload: () => import("./calc").then((m) => m.initOverload),
  bucket: () => import("./calc").then((m) => m.initBucket),
  hitratio: () => import("./cache").then((m) => m.initHitRatio),
  eviction: () => import("./cache").then((m) => m.initEviction),
  stampede: () => import("./cache").then((m) => m.initStampede),
  hotkey: () => import("./cache").then((m) => m.initHotKey),
  freshness: () => import("./cache").then((m) => m.initFreshness),
  jitter: () => import("./cache").then((m) => m.initJitter),
  quorum: () => import("./db").then((m) => m.initQuorum),
  isolation: () => import("./db").then((m) => m.initIsolation),
  writeshard: () => import("./db").then((m) => m.initWriteShard),
  btree: () => import("./db").then((m) => m.initBtree),
  pagewrite: () => import("./db").then((m) => m.initPageWrite),
  nplusone: () => import("./db").then((m) => m.initNPlusOne),
  replag: () => import("./db").then((m) => m.initReplag),
  fanout: () => import("./db").then((m) => m.initFanout),
  truetime: () => import("./db").then((m) => m.initTrueTime),
  majority: () => import("./consistency").then((m) => m.initMajority),
  gcounter: () => import("./consistency").then((m) => m.initCounter),
  vclock: () => import("./consistency").then((m) => m.initVClock),
  cl: () => import("./consistency").then((m) => m.initCl),
  inversion: () => import("./consistency").then((m) => m.initInversion),
  merkle: () => import("./consistency").then((m) => m.initMerkle),
  session: () => import("./consistency").then((m) => m.initSession),
};
