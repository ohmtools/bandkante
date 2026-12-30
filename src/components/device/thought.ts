import type { Paper } from "~/components/canvas/paper";
import type { JunctionState } from "~/lib/junction/state";
import { type Particles, thoughtAt } from "~/lib/particles";
import { JUNCTION } from "~/lib/places";

import { drawIons, gridOfBar, type Ion } from "./ions";
import { drawParticles } from "./particles";

/** Two crystals come together, and between them the depletion zone grows. */
export function drawThought(
  paper: Paper,
  {
    state,
    seconds,
    time,
    particles,
  }: {
    state: JunctionState;
    seconds: number;
    time: number;
    particles: Particles;
  },
) {
  const { context, width, height, ink } = paper;
  const { gap, zone, carriers, flashes } = thoughtAt(
    seconds,
    state,
    time,
    particles.carriers,
  );
  const end = (JUNCTION - gap / 2) * width;
  const start = (JUNCTION + gap / 2) * width;
  const [from, to] = [zone.u0 * width, zone.u1 * width];
  const crystals = new Path2D();
  const block = (x0: number, x1: number) =>
    crystals.roundRect(x0, 0.5, x1 - x0, height - 1, 10);
  if (gap > 0) {
    block(0.5, end);
    block(start, width - 0.5);
  } else block(0.5, width - 0.5);

  context.save();
  context.clip(crystals);
  context.fillStyle = ink("kind-pr");
  context.fillRect(0, 0, JUNCTION * width, height);
  context.fillStyle = ink("kind-ue");
  context.fillRect(JUNCTION * width, 0, width, height);
  context.fillStyle = ink("background");
  context.fillRect(from, 0, to - from, height);
  drawIons(
    paper,
    gridOfBar(paper).flatMap(({ x, rows }) =>
      rows.map((y): Ion => ({
        x,
        y,
        kind: x < JUNCTION * width ? "acceptor" : "donor",
        isBare: x > from && x < to,
      })),
    ),
  );
  drawParticles(paper, { carriers, flashes });
  context.restore();

  context.strokeStyle = ink("ring");
  context.lineWidth = 1;
  context.setLineDash([]);
  context.stroke(crystals);
}
