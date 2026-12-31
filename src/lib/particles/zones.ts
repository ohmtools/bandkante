import { type Hands } from "./hands";
import type { Stop, Task } from "./motes";
import type { Kind } from "./spot";

/** Slower than the currents are counted: everybody moves for them. */
export const PACE = 0.13;
/** Without a voltage so many cross a junction per second in each direction: the two currents cancel. */
const EXCHANGED = 0.6;
/** Moves through a zone: down the potential the field pulls, up it only few get, by diffusion. */
export const PULLED = 3;
export const CLIMBING = 6;

/** Of the smaller one of two currents against each other is only this share of the larger one. */
export const againstEachOther = (U: number, UT: number) =>
  EXCHANGED * Math.exp(-Math.abs(U) / UT);

/** What happens between the regions of a device with junctions */
export function acrossZones(
  hands: Hands,
  regions: readonly { kind: string }[],
  isMetal = false,
) {
  const isGone = (cell: number) => isMetal && cell === 0;
  const into = (cell: number): Task["then"] =>
    isGone(cell) ? "leaves" : { into: cell };
  const isPulledTo = (kind: Kind, cell: number) =>
    (regions[cell].kind === "n") === (kind === "electron");
  /** The edge of a region on the side of another one */
  const doorTo = (from: number, to: number): Stop => ({
    cell: from,
    x: from < to ? 1 : 0,
  });

  /** Through the zone between two regions */
  const passing = (kind: Kind, from: number, to: number): Task => {
    const isPulled = isPulledTo(kind, to);
    const moves = isPulled ? PULLED : CLIMBING;
    const zone = (from + to) / 2;
    const door = doorTo(from, to);
    const through = { ...door, cell: zone, moves, isPulled };
    return {
      stops: isGone(from) ? [through] : [door, through],
      then: into(to),
    };
  };
  /** Whoever is nearest to the zone goes through it; from a metal comes a new one. */
  const cross = (kind: Kind, from: number, to: number) => {
    const task = passing(kind, from, to);
    if (isGone(from)) hands.add(kind, { cell: (from + to) / 2, x: 0 }, task);
    else hands.send(kind, doorTo(from, to), task);
  };

  return {
    passing,
    cross,
    /** The field in a zone pulls a new pair apart. */
    createIn(zone: number, x: number) {
      const taskOf = (kind: Kind): Task => {
        const to = isPulledTo(kind, zone + 1) ? zone + 1 : zone - 1;
        const stop = { ...doorTo(zone, to), moves: PULLED, isPulled: true };
        return { stops: [stop], then: into(to) };
      };
      hands.createPair(
        { cell: zone, x, v: hands.drawHeight() },
        { electron: taskOf("electron"), hole: taskOf("hole") },
      );
    },
    /** At any voltage some cross against the current, near 0 V nearly as many. */
    exchange(zone: number, U: number, UT: number) {
      hands.times(againstEachOther(U, UT), () => {
        const kind = isMetal || hands.draw() < 0.5 ? "electron" : "hole";
        const [many, few] = isPulledTo(kind, zone + 1)
          ? [zone + 1, zone - 1]
          : [zone - 1, zone + 1];
        if (!isGone(few) && hands.free(few, kind).length === 0) return;
        cross(kind, few, many);
        cross(kind, many, few);
      });
    },
  };
}
