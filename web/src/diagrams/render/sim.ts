/** Simulation dispatch (family "sim"): one renderer per `sim` module. */
import type { SimSpec } from "../schema";
import { renderArena } from "./sim-arena";
import { renderBucket } from "./sim-bucket";
import { renderEviction, renderFreshness, renderHitRatio, renderHotKey, renderJitter, renderStampede } from "./sim-cache";
import { renderCapacity } from "./sim-capacity";
import { renderMaglev } from "./sim-maglev";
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
  }
}
