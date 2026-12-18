/** Simulation dispatch (family "sim"): one renderer per `sim` module. */
import type { SimSpec } from "../schema";
import { renderArena } from "./sim-arena";
import { renderBucket } from "./sim-bucket";
import { renderEviction, renderFreshness, renderHitRatio, renderHotKey, renderJitter, renderStampede } from "./sim-cache";
import { renderCapacity } from "./sim-capacity";
import { renderCl, renderCounter, renderInversion, renderMajority, renderMerkle, renderSession, renderVClock } from "./sim-consistency";
import { renderBtree, renderFanout, renderIsolation, renderNPlusOne, renderPageWrite, renderQuorum, renderReplag, renderTrueTime, renderWriteShard } from "./sim-db";
import { renderMaglev } from "./sim-maglev";
import { renderAck, renderGroup, renderMqCap, renderQueue, renderRebalance, renderRemap, renderRetryAmp, renderWindows } from "./sim-mq";
import { renderOverload } from "./sim-overload";
import { renderRing } from "./sim-ring";
import { renderScaling } from "./sim-scaling";

export function renderSim(spec: SimSpec): string {
  switch (spec.sim) {
    case "scaling":
      return renderScaling(spec);
    case "ring":
      return renderRing(spec);
    case "maglev":
      return renderMaglev(spec);
    case "capacity":
      return renderCapacity(spec);
    case "overload":
      return renderOverload(spec);
    case "bucket":
      return renderBucket(spec);
    case "arena":
      return renderArena(spec);
    case "hitratio":
      return renderHitRatio(spec);
    case "eviction":
      return renderEviction(spec);
    case "stampede":
      return renderStampede(spec);
    case "hotkey":
      return renderHotKey(spec);
    case "freshness":
      return renderFreshness(spec);
    case "jitter":
      return renderJitter(spec);
    case "quorum":
      return renderQuorum(spec);
    case "isolation":
      return renderIsolation(spec);
    case "writeshard":
      return renderWriteShard(spec);
    case "btree":
      return renderBtree(spec);
    case "pagewrite":
      return renderPageWrite(spec);
    case "nplusone":
      return renderNPlusOne(spec);
    case "replag":
      return renderReplag(spec);
    case "fanout":
      return renderFanout(spec);
    case "truetime":
      return renderTrueTime(spec);
    case "majority":
      return renderMajority(spec);
    case "gcounter":
      return renderCounter(spec);
    case "vclock":
      return renderVClock(spec);
    case "cl":
      return renderCl(spec);
    case "inversion":
      return renderInversion(spec);
    case "merkle":
      return renderMerkle(spec);
    case "session":
      return renderSession(spec);
    case "group":
      return renderGroup(spec);
    case "retryamp":
      return renderRetryAmp(spec);
    case "mqcap":
      return renderMqCap(spec);
    case "windows":
      return renderWindows(spec);
    case "ack":
      return renderAck(spec);
    case "remap":
      return renderRemap(spec);
    case "rebalance":
      return renderRebalance(spec);
    case "queue":
      return renderQueue(spec);
  }
}
