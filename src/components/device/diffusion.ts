import type { Paper } from "~/components/canvas/paper";
import { segments } from "~/components/canvas/lines";
import { widthOf, write } from "~/components/canvas/text";
import type { BipolarState } from "~/lib/bipolar/state";
import type { Places } from "~/lib/places";

const LONGEST = 1.25;
/** From the lower edge of the device */
const BELOW = 10;

/** The neutral base, the name of the diffusion length in it and how many bases it is long; null where the zones have met */
export function lengthInBase(
  { values, settings }: BipolarState,
  { regions }: Places,
) {
  const { from, to, u0, u1 } = regions[2];
  if (to <= from) return null;
  const name = settings.type === "npn" ? "L_n" : "L_p";
  return { name, u0, u1, share: values.Ln / (to - from) };
}

/** An arrow as long as the length is beside the base; one that is much longer is broken. */
export function drawLength(paper: Paper, state: BipolarState, places: Places) {
  const { context, width, height, ink } = paper;
  const length = lengthInBase(state, places);
  if (!length) return;
  const { name, u0, u1, share } = length;
  const from = u0 * width;
  const wide = Math.min(LONGEST, share) * (u1 - u0) * width;
  const to = Math.min(width - 8, from + wide);
  const isBroken = share > LONGEST;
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
