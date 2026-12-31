import { segments, tip } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { widthOf, write } from "~/components/canvas/text";
import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import { isMirrored } from "~/lib/mirror";
import type { Places } from "~/lib/places";
import { QUANTITIES } from "~/lib/quantities";

import type { LayeredState } from "../lens/view";

const TIP = 6;
/** So far an arrow reaches into the regions beside its zone, px */
const BEYOND = 8;
/** From the lower edge of a transistor, below the handle of its base and above its diffusion length, px */
const LOW = 23;
/** In a low device an arrow with its name has room below the name of the effect, px. */
const BELOW_EFFECT = 54;
/** Between an arrow and its name, px */
const APART = 9;
/** From the edge of the device to a name, px */
const EDGE = 4;

export interface Voltage {
  name: string;
  /** A positive voltage points to the lower potential; px */
  from: readonly [x: number, y: number];
  to: readonly [x: number, y: number];
  /** Left end of the name on its base line */
  at: { x: number; y: number };
}

/** Over ions and carriers, so both have a ground of their own. */
export function drawVoltage(paper: Paper, { name, from, to, at }: Voltage) {
  const { context, ink } = paper;
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const long = Math.hypot(dx, dy);
  const way = { x: (TIP * dx) / long, y: (TIP * dy) / long };
  const line = [[...from, to[0] - way.x, to[1] - way.y]] as const;
  const ground = ink("background", 0.85);
  context.fillStyle = ground;
  context.beginPath();
  const wide = widthOf(paper, name, "symbol");
  context.roundRect(at.x - 3, at.y - 11, wide + 6, 17, 4);
  context.fill();
  segments(paper, line, { colour: ground, width: 5 });
  segments(paper, line, { colour: ink("foreground"), width: 1.5 });
  tip(paper, { x: to[0], y: to[1] }, way, ink("foreground"));
  write(paper, name, { style: "symbol", colour: "foreground", ...at });
}

/** "U_D − U_BE" with the signs that are shown: the voltages of pnp and pFET are turned (p. 122, 187). */
export const barrierName = (
  UD: string,
  U: string,
  settings: State["settings"],
) => `${UD} ${isMirrored(settings) ? "+" : "−"} ${U}`;

function namesOf(state: LayeredState) {
  switch (state.simulation) {
    case "crystal":
      return [];
    case "junction":
      return [QUANTITIES.barrier.text];
    case "bipolar":
      return [
        barrierName("U_DBE", "U_BE", state.settings),
        barrierName("U_DBC", "U_BC", state.settings),
      ];
  }
}

/** Across each depletion zone of a bar what is left of its diffusion voltage, from the n to the p side */
export function voltagesInBar(
  paper: Paper,
  state: LayeredState,
  { regions }: Places,
): Voltage[] {
  const { width, height } = paper;
  const names = namesOf(state);
  const isAlone = names.length === 1;
  const y = isAlone ? Math.max(height / 2, BELOW_EFFECT) : height - LOW;
  const zones = regions.flatMap((region, i) =>
    region.kind === "depletion" ? [i] : [],
  );
  return names.map((name, nth) => {
    const i = zones[nth];
    const { u0, u1 } = regions[i];
    const [before, after] = [regions[i - 1], regions[i + 1]];
    // Two arrows share the base and do not meet in it.
    const reach = (beside: typeof before) =>
      Math.min(BEYOND, ((beside.u1 - beside.u0) * width) / 2);
    const left = u0 * width - reach(before);
    const right = u1 * width + reach(after);
    // A metal is the p side of its contact.
    const isLeftwards = after.kind === "n" || before.kind === "p";
    const [from, to] = isLeftwards ? [right, left] : [left, right];
    const wide = widthOf(paper, name, "symbol");
    // Away from the base, or they would lie on each other over a short one.
    const x = isAlone
      ? (left + right - wide) / 2
      : nth === 0
        ? u1 * width - wide
        : u0 * width + EDGE;
    return {
      name,
      from: [from, y],
      to: [to, y],
      at: {
        x: clamp(x, EDGE, width - EDGE - wide),
        y: y - APART,
      },
    };
  });
}
