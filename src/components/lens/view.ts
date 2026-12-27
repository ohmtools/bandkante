import type { Token } from "~/components/canvas/paper";
import type { State } from "~/lib/device";
import { type Places, placesOf } from "~/lib/places";
import type { Layered, Profile } from "~/lib/profile";

import type { View as ViewOfDevice } from "../device/view";

/** What a lens shows */
export interface View<S extends State = State> extends ViewOfDevice<S> {
  shadows: readonly { colour: Token; state: S }[];
}

/** One of the devices that lie over each other in a picture */
export interface Layer {
  /** Of a shadow; the state has colours of its own. */
  colour: Token | null;
  /** Width of its lines, px */
  thick: number;
}

/** From back to front, with what is drawn of each */
export const layersOf = <S extends State, T>(
  { state, shadows }: View<S>,
  of: (state: S) => T,
): (T & Layer)[] => [
  ...shadows.map(({ colour, state }) => ({ ...of(state), colour, thick: 1.5 })),
  { ...of(state), colour: null, thick: 2 },
];

export type LayeredState = Extract<State, Layered>;

export interface Sampled extends Profile {
  places: Places;
  /** From 0 to 1 over the screen */
  u: Float64Array;
}

const STEPS = 240;
const evenly = Array.from({ length: STEPS + 1 }, (_, i) => i / STEPS);
const known = new WeakMap<LayeredState, Sampled>();

/** Nearer to each other two Fermi levels are one line, eV. */
const ONE_LEVEL = 1e-3;
export const isOneLevel = (one: number, other: number) =>
  !(Math.abs(one - other) >= ONE_LEVEL);

/** Electrons and holes have the same one everywhere: W_F */
export const hasOneLevel = ({ WFn, WFp }: Profile) =>
  WFn.every((W, i) => isOneLevel(W, WFp[i]));

/** The first even place from there on, and `more` places farther */
export const evenFrom = (u: number, more = 0) =>
  (Math.ceil(u * STEPS - 1e-9) + more) / STEPS;

/** At even places of the screen, not of the device: its zones are drawn far too wide and need them. The edge of a metal is a place, too: the bands beside it are highest there. */
export function sampled(state: LayeredState): Sampled {
  const before = known.get(state);
  if (before) return before;
  const places = placesOf(state);
  const metal = places.regions.filter(({ kind }) => kind === "metal");
  const u = Float64Array.from([...evenly, ...metal.map(({ u1 }) => u1)]).sort();
  const now = {
    ...state.profile(u.map(places.xOf)),
    places: {
      ...places,
      // A zone that has met the other one leaves a block without a width.
      blocks: places.blocks.filter(({ u0, u1 }) => u1 - u0 > 1e-9),
    },
    u,
  };
  known.set(state, now);
  return now;
}
