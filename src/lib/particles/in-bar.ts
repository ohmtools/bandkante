import type { CrystalState } from "~/lib/crystal/state";
import { clamp } from "~/lib/clamp";
import type { Places } from "~/lib/places";

import { shiftOf } from "./currents";
import { numberOf } from "./finer";
import { type Hands, STEP } from "./hands";
import type { Task } from "./motes";
import type { Kind } from "./spot";
import type { Group } from "./standing";

const MOST_IONISED = 0.99;
/** s */
const LIFE_IN_LIGHT = 2.7;
const ASIDE = 0.02;
/** A lamp at the edge drives nobody out of the bar. */
const inside = (x: number) => clamp(x, 0.02, 0.98);

export function inBar(
  hands: Hands,
  state: CrystalState,
  [electrons, holes]: Group[],
  { lit }: Places,
) {
  const { draw, drawHeight, free, createPair, recombine } = hands;
  /** Where the field pulls them, without one to any side */
  const endOf = ({ drift }: Group) =>
    drift ? Number(drift > 0) : Math.round(draw());
  for (const group of [electrons, holes])
    hands.times(numberOf(group.count) * Math.abs(group.drift!), () => {
      const x = endOf(group);
      hands.leave(group, { x });
      hands.enter(group, { x: 1 - x });
    });

  const missingOf = ({ kind, count }: Group) =>
    numberOf(count) - free(0, kind).length;
  const [few, many] =
    electrons.count < holes.count ? [electrons, holes] : [holes, electrons];
  const create = () => createPair({ cell: 0, x: draw(), v: drawHeight() });
  const loseOne = () => recombine(hands.oneOf(free(0, few.kind)));
  hands.each(missingOf(few), create);
  hands.each(-missingOf(few), loseOne);
  hands.times(hands.paceOf("thermal pairs"), () => {
    create();
    loseOne();
  });

  // Bound carriers come from their impurities and go back to them, others through the contacts.
  const isBound = state.ionised < MOST_IONISED;
  hands.each(missingOf(many), () => {
    if (isBound) hands.add(many.kind, { cell: 0, x: draw() }).fades = "in";
    else hands.enter(many, { x: 1 - endOf(many) });
  });
  hands.each(-missingOf(many), () => {
    if (isBound) hands.oneOf(free(0, many.kind)).fades = "out";
    else hands.leave(many, { x: endOf(many) });
  });

  hands.times(hands.paceOf("light pairs"), () => {
    const from = hands.drawBetween(lit!.u0, lit!.u1);
    const at = { cell: 0, x: from, v: drawHeight() };
    const x = from + shiftOf(state) + ASIDE * (2 * draw() - 1);
    const goal = { ...at, x: inside(x) };
    /** The field pulls the partners a little apart on the way. */
    const taskOf = (kind: Kind): Task => {
      const charge = kind === "electron" ? -1 : 1;
      const aside = ASIDE * charge * Math.sign(state.settings.U);
      const halfway = { cell: 0, x: inside((from + goal.x) / 2 + aside) };
      const moves = Math.round(LIFE_IN_LIGHT / STEP / 2);
      const stops = [halfway, goal].map((stop) => ({ ...stop, moves }));
      return { stops, then: "recombines" };
    };
    createPair(at, { electron: taskOf("electron"), hole: taskOf("hole") });
  });
}
