/** Simulation dispatch (family "sim"): one renderer per `sim` module. */
import type { SimSpec } from "../schema";
import { renderArena } from "./sim-arena";
import { renderBucket } from "./sim-bucket";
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
  }
}
