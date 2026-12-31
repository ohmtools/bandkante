import type { JunctionState } from "~/lib/junction/state";
import type { Places } from "~/lib/places";

import type { Hands } from "./hands";
import { fieldsOf } from "./minorities";
import type { Task } from "./motes";
import type { Kind } from "./spot";
import type { Group } from "./standing";
import { acrossZones, CLIMBING, PACE } from "./zones";

const ZONE = 1;
const [IN_P, IN_N] = [0, 2];
/** Two set out together to meet in the zone. */
const TOGETHER = 1;

const FORWARD = [
  "over the barrier",
  "recombination in the depletion zone",
  "tunnel",
  "electrons injected into p",
  "holes injected into n",
] as const;
type Forward = (typeof FORWARD)[number];

/** Each current is counted by its logarithm. Beside the photocurrent the forward ones are together only as large as they are, or the sum would have the wrong direction. */
function shareBesideLight({ paceOf }: Hands, { values }: JunctionState) {
  const forward = values.j - values.jph;
  if (!(values.jph < 0 && forward > 0)) return 1;
  const counted = FORWARD.reduce((sum, name) => sum + paceOf(name), 0);
  const wanted = (paceOf("light pairs") * forward) / -values.jph;
  return Math.min(1, wanted / counted) || 0;
}

export function inJunction(
  hands: Hands,
  state: JunctionState,
  groups: Group[],
  { regions, lit }: Places,
) {
  const { draw, drawBetween, free, times } = hands;
  const fields = fieldsOf(state);
  const isMetal = state.settings.metal;
  const { passing, cross, createIn, exchange } = acrossZones(
    hands,
    regions,
    isMetal,
  );
  const paceOf = (name: string) => PACE * hands.paceOf(name);
  const besideLight = shareBesideLight(hands, state);
  const forwardPaceOf = (name: Forward) => besideLight * paceOf(name);

  const meetInZone = (from: number, to: number) => {
    if (!isMetal && free(IN_P, "hole").length === 0) return;
    if (free(IN_N, "electron").length === 0) return;
    const at = { cell: ZONE, x: drawBetween(from, to), v: hands.drawHeight() };
    const taskFrom = (cell: number, x: number): Task => ({
      stops: [
        { cell, x, moves: TOGETHER },
        { ...at, moves: CLIMBING },
      ],
      then: "recombines",
    });
    hands.send("electron", { cell: IN_N, x: 0 }, taskFrom(IN_N, 0));
    if (isMetal) hands.add("hole", { cell: ZONE, x: 0 }, taskFrom(ZONE, 0));
    else hands.send("hole", { cell: IN_P, x: 1 }, taskFrom(IN_P, 1));
  };
  const createAt = (
    cell: number,
    x: number,
    tasks?: Partial<Record<Kind, Task>>,
  ) => hands.createPair({ cell, x, v: hands.drawHeight() }, tasks);
  /** The photocurrent: also from beside the zone its minorities reach it. */
  const createInLight = () => {
    const u = drawBetween(lit!.u0, lit!.u1);
    const cell = regions.findIndex(({ u1 }) => u <= u1);
    const { u0, u1 } = regions[cell];
    const x = (u - u0) / (u1 - u0);
    if (cell === ZONE) createIn(ZONE, x);
    else if (cell === IN_N)
      createAt(cell, x, { hole: passing("hole", IN_N, IN_P) });
    else if (!isMetal)
      createAt(cell, x, { electron: passing("electron", IN_P, IN_N) });
  };

  times(forwardPaceOf("over the barrier"), () =>
    state.jTh > 0
      ? cross("electron", IN_N, IN_P)
      : cross("electron", IN_P, IN_N),
  );
  times(forwardPaceOf("recombination in the depletion zone"), () =>
    meetInZone(0, 1),
  );
  times(forwardPaceOf("tunnel"), () => meetInZone(0.4, 0.6));
  times(paceOf("tunnel backwards"), () =>
    createIn(ZONE, drawBetween(0.4, 0.6)),
  );
  times(paceOf("breakdown"), () => createIn(ZONE, draw()));
  times(paceOf("generation in the depletion zone"), () =>
    createIn(ZONE, drawBetween(0.3, 0.7)),
  );
  times(paceOf("light pairs"), createInLight);
  exchange(ZONE, state.values.Uj, state.values.UT);

  for (const group of groups) {
    const { cell, kind } = group;
    if (!group.isStored) continue;
    const isInP = cell === IN_P;
    const arriving = forwardPaceOf(
      isInP ? "electrons injected into p" : "holes injected into n",
    );
    const { spread, toContact = 0 } = fields[cell].minorities ?? {};
    const j = isInP ? state.jn : state.values.jpS;
    const drawnOut = j < 0 ? 1 - (group.recombining ?? 0) : 0;
    const beyond = isInP ? IN_N : IN_P;
    hands.keepStored(group, {
      arriving,
      come() {
        const { u0, u1 } = regions[cell];
        const from = Math.max(u0, lit?.u0 ?? 1);
        const to = Math.min(u1, lit?.u1 ?? 0);
        if (arriving > 0) cross(kind, beyond, cell);
        else if (from < to)
          createAt(cell, (drawBetween(from, to) - u0) / (u1 - u0));
        else createAt(cell, spread?.(draw()) ?? draw());
      },
      go() {
        const fate = draw();
        if (fate < drawnOut) cross(kind, cell, beyond);
        else if (fate < drawnOut + (1 - drawnOut) * toContact)
          hands.leave(group, { x: isInP ? 0 : 1 });
        else hands.recombine(hands.oneOf(free(cell, kind)));
      },
    });
  }
  for (const group of groups) if (!group.isStored) hands.keepNeutral(group);
}
