/** Family dispatch: one spec → its figure markup (build time). */
import type { DiagramSpec } from "../schema";
import { renderFlow } from "./flow";
import { renderLadder } from "./ladder";
import { renderNines } from "./nines";
import { renderSaturation } from "./saturation";
import { renderSequence } from "./sequence";
import { renderSim } from "./sim";
import { renderState } from "./state";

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
    case "sequence":
      return renderSequence(spec);
    case "state":
      return renderState(spec);
    case "sim":
      return renderSim(spec);
  }
}
