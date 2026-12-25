import type { Paper } from "~/components/canvas/paper";
import { segments } from "~/components/canvas/lines";
import { widthOf, write } from "~/components/canvas/text";
import type { BipolarState } from "~/lib/bipolar/state";
import type { Places } from "~/lib/places";

const LONGEST = 1.25;
/** From the lower edge of the device */
const BELOW = 10;

/** The arrow of the diffusion length in the neutral base, as long as it is beside the base; one that is much longer is broken. */
export function lengthOf(
  { values, settings }: BipolarState,
  { regions }: Places,
  width: number,
) {
  const base = regions[2];
  const neutral = base.to - base.from;
  if (!(neutral > 0)) return null;
  const share = values.Ln! / neutral;
  const from = base.u0 * width;
  const length = Math.min(LONGEST, share) * (base.u1 - base.u0) * width;
  return {
    from,
    to: Math.min(width - 8, from + length),
    isBroken: share > LONGEST,
    name: settings.type === "npn" ? "L_n" : "L_p",
  };
}

export function drawLength(paper: Paper, state: BipolarState, places: Places) {
  const { context, width, height, ink } = paper;
  const arrow = lengthOf(state, places, width);
  if (!arrow) return;
  const { from, to, isBroken, name } = arrow;
  const y = height - BELOW;
  const colour = ink("muted-foreground");
  // Two slanted strokes, 4 apart, stand in the gap of a broken line.
  const middle = from + 0.6 * (to - from);
  segments(
    paper,
    [
      [from, y - 4, from, y + 4],
      ...(isBroken
        ? ([
            [from, y, middle - 2, y],
            [middle - 4, y + 4, middle, y - 4],
            [middle, y + 4, middle + 4, y - 4],
            [middle + 2, y, to - 5, y],
          ] as const)
        : ([[from, y, to - 5, y]] as const)),
    ],
    { colour },
  );
  context.fillStyle = colour;
  context.beginPath();
  context.moveTo(to, y);
  context.lineTo(to - 5, y - 3);
  context.lineTo(to - 5, y + 3);
  context.closePath();
  context.fill();

  const fits = to + 4 + widthOf(paper, name, "symbol", 11) <= width - 8;
  write(paper, name, {
    style: "symbol",
    size: 11,
    halo: { ground: "background" },
    ...(fits ? { x: to + 4, y: y + 3 } : { x: from + 4, y: y - 5 }),
  });
}
