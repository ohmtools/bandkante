import type { Paper } from "~/components/canvas/paper";
import type { Particles } from "~/lib/particles";

import { drawCarriers, drawFlash, sizeOn } from "./carriers";

export function drawParticles(
  paper: Paper,
  { carriers, flashes }: Pick<Particles, "carriers" | "flashes">,
) {
  const { width, height } = paper;
  const size = sizeOn(paper);
  for (const flash of flashes)
    drawFlash(paper, flash, flash.u * width, flash.v * height, size);
  drawCarriers(paper, carriers, size, ({ u, v }) => ({
    x: u * width,
    y: v * height,
  }));
}
