import type { State } from "~/lib/device";
import { placesOf, type Span } from "~/lib/places";

/** The minorities of a neutral region at one moment */
export interface Minorities {
  /** All of them, cm⁻² */
  amount: number;
  /** How many there are for each majority */
  ratio: number;
  /** Their mean density over the largest one: 1/2 of a triangle, 1 where they are even */
  fullness: number;
  /** So many of those that come through one side go on to the other: the contact, where a region is short */
  toContact: number;
  /** Left of which share of the region this share of them is */
  spread(share: number): number;
}

/** A region on the screen, with where its minorities are */
export interface Field extends Span {
  minorities?: Minorities;
}

const CELLS = 64;

/** Densities in cells of the same width, from the left; `width`: of the region, cm */
export function minoritiesFrom(
  minorities: ArrayLike<number>,
  majorities: ArrayLike<number>,
  width: number,
): Minorities {
  const cells = minorities.length;
  const until = [0];
  let [most, others] = [0, 0];
  for (let i = 0; i < cells; i++) {
    until.push(until[i] + minorities[i]);
    most = Math.max(most, minorities[i]);
    others += majorities[i];
  }
  const all = until[cells];
  const [left, right] = [1, cells - 1].map((i) =>
    Math.abs(minorities[i] - minorities[i - 1]),
  );
  const steeper = Math.max(left, right);
  return {
    toContact: steeper > 0 ? Math.min(left, right) / steeper : 0,
    amount: (all / cells) * width,
    ratio: others > 0 ? all / others : 0,
    fullness: most > 0 ? all / cells / most : 1,
    spread(share) {
      if (!(all > 0)) return share;
      const wanted = share * all;
      let [i, end] = [0, cells];
      while (end - i > 1) {
        const middle = (i + end) >> 1;
        if (until[middle] <= wanted) i = middle;
        else end = middle;
      }
      const inside =
        minorities[i] > 0 ? (wanted - until[i]) / minorities[i] : 0;
      return Math.min(1, (i + inside) / cells);
    },
  };
}

const known = new WeakMap<State, readonly Field[]>();

/** The regions as they are drawn: every frame asks for them, and several times. */
export function fieldsOf(state: State): readonly Field[] {
  const before = known.get(state);
  if (before) return before;
  const { regions } = placesOf(state);
  const fields = regions.map(({ kind, from, to, u0, u1 }): Field => {
    const isNeutral = (kind === "n" || kind === "p") && to > from;
    if (!isNeutral || !("profile" in state)) return { u0, u1 };
    const { n, p } = state.profile(
      Float64Array.from(
        { length: CELLS },
        (_, i) => from + ((i + 0.5) / CELLS) * (to - from),
      ),
    );
    const [few, many] = kind === "n" ? [p, n] : [n, p];
    return { u0, u1, minorities: minoritiesFrom(few, many, to - from) };
  });
  known.set(state, fields);
  return fields;
}
