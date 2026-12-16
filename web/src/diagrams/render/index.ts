/** Family dispatch: one spec → its figure markup (build time). */
import type { DiagramSpec } from "../schema";
import { renderFlow } from "./flow";
import { renderLadder } from "./ladder";
import { renderNines } from "./nines";
import { renderSaturation } from "./saturation";

export function renderSpec(spec: DiagramSpec): string {
  switch (spec.family) {
    case "flow":
      return renderFlow(spec);
    case "ladder":
      return renderLadder(spec);
    case "nines":
      return renderNines(spec);
    case "saturation":
      return renderSaturation(spec);
  }
}
