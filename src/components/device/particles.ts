import type { Paper } from "~/components/canvas/paper";
import type { Particles } from "~/lib/particles";

import { drawCarrier, drawFlash } from "./carriers";

export function drawParticles(
  paper: Paper,
  { carriers, flashes }: Pick<Particles, "carriers" | "flashes">,
) {
  const { width, height } = paper;
  for (const flash of flashes)
    drawFlash(paper, flash, flash.u * width, flash.v * height);
  for (const carrier of carriers)
    drawCarrier(paper, carrier, carrier.u * width, carrier.v * height);
}
