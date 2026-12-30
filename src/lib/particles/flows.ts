import type { BipolarState } from "~/lib/bipolar/state";
import { clamp } from "~/lib/clamp";
import type { CrystalState } from "~/lib/crystal/state";
import type { State } from "~/lib/device";
import { isLit } from "~/lib/light";
import type { MosfetState } from "~/lib/mosfet/state";
import { placesOf, type Places, WELL } from "~/lib/places";

import { type Field, fieldsOf } from "./minorities";
import { inRegion, type Kind, onDevice, type Spot } from "./spot";
import { BASE_CONTACT, BULK, DRAIN_PAD, kindsOf, SOURCE_PAD } from "./standing";

/** What one pass shows: a carrier, or a pair that is created, recombines, or both */
export interface Pass {
  /** The spots each carrier passes, from the first to the last */
  ways: Partial<Record<Kind, readonly Spot[]>>;
  isCreated?: boolean;
  recombines?: boolean;
  /** When it is at each spot of the way that has as many, as a share of the turn; without them its speed is even. */
  times?: readonly number[];
  /** How far the electron swings to the right and the hole to the left on the way */
  bow?: number;
}

/** From 0 to 1, for each number another one, always the same for the same pass */
type Draw = (what: number) => number;

/** Carriers that stand for a current, one after the other */
export interface Flow {
  name: (typeof FLOWS)[number];
  /** So many on their way, each drawn as `FINER` dots; the last one runs only in a part of its turns. */
  count: number;
  /** Passes per second of particle time */
  rate: number;
  pass(draw: Draw): Pass;
}

export const FLOWS = [
  "thermal pairs",
  "light pairs",
  "through the base",
  "base current into the injecting region",
  "generation at the blocking junction",
  "punch-through",
  "channel",
  "drain diode reverse",
  "drain diode forward",
  "source diode reverse",
  "source diode forward",
] as const;

const HEIGHT = { top: 0.12, bottom: 0.88 };
const height = (share: number, { top, bottom } = HEIGHT) =>
  top + share * (bottom - top);

const LEFT = (v: number) => onDevice(0, v);
const RIGHT = (v: number) => onDevice(1, v);

/** Where the drift carries the pairs of the light until they recombine, widths */
export const shiftOf = ({ ambipolar, settings }: CrystalState) =>
  Math.sign(ambipolar) * clamp(settings.U / 40, -0.25, 0.25);

function inBar(state: CrystalState, { lit }: Places): Flow[] {
  const { settings, values, excessMax } = state;
  if (!(values.n0 > 0)) return [];
  const toTheRight = settings.U > 0 ? -1 : 1;
  const flows: Flow[] = [
    {
      name: "thermal pairs",
      count: 1,
      rate: 0.08,
      pass(draw) {
        const way = [
          onDevice(
            height(draw(0), { top: 0.05, bottom: 0.95 }),
            height(draw(1)),
          ),
          onDevice(
            height(draw(2), { top: 0.05, bottom: 0.95 }),
            height(draw(3)),
          ),
        ];
        return {
          ways: { electron: way, hole: way },
          isCreated: true,
          recombines: true,
          bow: 0.03 * toTheRight,
        };
      },
    },
  ];
  if (!isLit(state) || !(excessMax > 0)) return flows;
  const shift = shiftOf(state);
  flows.push({
    name: "light pairs",
    count: clamp(1.2 * Math.log10(excessMax / 1e8), 1, 10),
    rate: 0.35,
    pass(draw) {
      const from = lit!.u0 + draw(0) * (lit!.u1 - lit!.u0);
      const to = clamp(from + shift + 0.03 * (2 * draw(1) - 1), 0.02, 0.98);
      const way = [
        onDevice(from, height(draw(2))),
        onDevice(to, height(draw(3))),
      ];
      return {
        ways: { electron: way, hole: way },
        isCreated: true,
        recombines: true,
        bow: 0.015 * toTheRight,
      };
    },
  });
  return flows;
}

/** Injecting is the junction with the higher voltage; from there `reached` of the carriers arrive at the other one. */
function injectionOf({ values, UjBE, UjBC }: BipolarState) {
  const isInverse = UjBC > UjBE;
  const [injected, arriving] = isInverse
    ? [values.jnC, values.jnE]
    : [values.jnE, values.jnC];
  return {
    isInverse,
    j: Math.abs(injected),
    reached: clamp(arriving / injected || 0),
    /** Voltage of the junction that does not inject */
    other: isInverse ? UjBE : UjBC,
  };
}

/** So many recombine in the picture, or one would not see it. */
const LEAST_RECOMBINING = 0.05;

/** How much longer the injected carriers stay on a stretch of the base than elsewhere, where they are most */
const STAY = 4;
const PIECES = 16;

/**
 * The way through the base, for the carriers of a current that loses the share `recombining` on it. They diffuse the
 * faster the fewer they are: so as many are on every stretch of it as the profile says.
 */
function throughBase(
  fields: readonly Field[],
  isInverse: boolean,
  recombining: number,
) {
  const { u0, u1, minorities } = fields[2];
  const { spread = (share: number) => share, fullness = 1 } = minorities ?? {};
  const [before, after] = isInverse ? [1 - u1, u0] : [u0, 1 - u1];
  /** Time in the base until this share of all that are in it lies behind */
  const passed = (share: number) => -Math.log(1 - recombining * share);
  const stay = (STAY * fullness * (u1 - u0)) / passed(1);
  const whole = before + stay * passed(1) + after;
  const spotAt = (share: number, v: number) =>
    inRegion(2, spread(isInverse ? 1 - share : share), v);

  /** From the injecting side to where a `share` of all lies behind, or through all of it */
  return (v: number, share = 1) => {
    const [near, far] = isInverse ? [RIGHT, LEFT] : [LEFT, RIGHT];
    const shares = Array.from({ length: PIECES + 1 }, (_, i) => i / PIECES);
    const until = [...shares.filter((one) => one < share), share];
    const way = [near(v), ...until.map((one) => spotAt(one, v))];
    const times = [
      0,
      ...until.map((one) => (before + stay * passed(one)) / whole),
    ];
    return share < 1
      ? { way, times }
      : { way: [...way, far(v)], times: [...times, 1] };
  };
}

function inBipolar(state: BipolarState): Flow[] {
  const [major, minor] = kindsOf(state);
  if (state.case === "punch")
    return [
      {
        name: "punch-through",
        count: 12,
        rate: 0.6,
        pass(draw) {
          const v = height(draw(0));
          return { ways: { [major]: [LEFT(v), RIGHT(v)] } };
        },
      },
    ];

  const { isInverse, j, reached, other } = injectionOf(state);
  const count = clamp(4 * Math.log10(j / 1e-9) || 0, 0, 35);

  // Regions and shares from the junction that injects: all ways are mirrored for the inverse operation.
  const region = (number: number, u: number, v: number) =>
    isInverse ? inRegion(4 - number, 1 - u, v) : inRegion(number, u, v);
  const [near, far] = isInverse ? [RIGHT, LEFT] : [LEFT, RIGHT];
  const recombining = clamp(1 - reached, LEAST_RECOMBINING, 0.98);
  const through = throughBase(fieldsOf(state), isInverse, recombining);
  return [
    {
      name: "through the base",
      count,
      rate: 0.35,
      pass(draw) {
        const v = height(draw(0), { top: 0.12, bottom: 0.8 });
        if (draw(1) >= recombining) {
          const { way, times } = through(v);
          return { ways: { [major]: way }, times };
        }
        const { way, times } = through(v, draw(2));
        return {
          ways: { [major]: way, [minor]: [BASE_CONTACT, way.at(-1)!] },
          times,
          recombines: true,
        };
      },
    },
    {
      name: "base current into the injecting region",
      count: count > 0 ? 1 : 0,
      rate: 0.12,
      pass(draw) {
        const v = height(draw(0));
        const place = region(0, 0.1 + 0.8 * draw(1), v);
        return {
          ways: { [major]: [near(v), place], [minor]: [BASE_CONTACT, place] },
          recombines: true,
        };
      },
    },
    {
      name: "generation at the blocking junction",
      count: other < 0 ? 1 : 0,
      rate: 0.1,
      pass(draw) {
        const v = height(draw(0));
        const place = region(3, 0.5, v);
        return {
          ways: { [major]: [place, far(v)], [minor]: [place, BASE_CONTACT] },
          isCreated: true,
        };
      },
    },
  ];
}

/** What the picture of the base cannot show: how few recombine really, or how few arrive */
export function noteOf(
  state: BipolarState,
): { kind: "drawn" | "few"; share: number } | null {
  if (state.case !== "active" && state.case !== "saturation") return null;
  const { jnE, jnC } = state.values;
  const arriving = jnC / jnE;
  if (!(arriving >= 0 && arriving <= 1)) return null;
  if (1 - arriving < LEAST_RECOMBINING)
    return { kind: "drawn", share: 1 - arriving };
  return arriving < 0.5 ? { kind: "few", share: arriving } : null;
}

/** Below the oxide, and where the channel is left behind the pinch-off point */
const ALONG = 0.35;
const LEFT_BY = 0.06;

function inMosfet(state: MosfetState): Flow[] {
  const { settings, values, pinchedOff } = state;
  const [channel, substrate] = kindsOf(state);
  const { Ich, IBD } = values;
  const end = 1 - WELL - (1 - 2 * WELL) * (pinchedOff / settings.L);
  const countOf = (current: number) =>
    current > 1e-13 ? Math.min(10, 1.5 * Math.log10(current / 1e-14)) : 0;
  /** What crosses the junction between the substrate and the well at one end */
  const throughWell = (end: "source" | "drain", current: number): Flow[] => {
    const isSource = end === "source";
    const pad = isSource ? SOURCE_PAD : DRAIN_PAD;
    const pairAt = (draw: Draw, top: number, bottom: number) => {
      const u = height(draw(0), { top: 0.84, bottom: 0.97 });
      return onDevice(isSource ? 1 - u : u, height(draw(1), { top, bottom }));
    };
    return [
      {
        name: `${end} diode reverse`,
        count: countOf(-current),
        rate: 0.3,
        pass(draw) {
          const place = pairAt(draw, 0.73, 0.77);
          return {
            ways: { [channel]: [place, pad], [substrate]: [place, BULK] },
            isCreated: true,
          };
        },
      },
      {
        name: `${end} diode forward`,
        count: countOf(current),
        rate: 0.3,
        pass(draw) {
          const place = pairAt(draw, 0.55, 0.65);
          return {
            ways: { [channel]: [pad, place], [substrate]: [BULK, place] },
            recombines: true,
          };
        },
      },
    ];
  };
  return [
    {
      name: "channel",
      count: clamp(2.2 * Math.log10(Math.abs(Ich) / 1e-12), 0, 16),
      rate: 0.3,
      pass(draw) {
        const v = ALONG + 0.02 * draw(0);
        const below = 0.05 * draw(1);
        const way = [
          SOURCE_PAD,
          onDevice(0.13, 0.4 + below),
          onDevice(WELL, v),
          onDevice(end, v),
          onDevice(1 - WELL, end < 1 - WELL ? v + LEFT_BY : v),
          onDevice(0.87, 0.4 + below),
          DRAIN_PAD,
        ];
        return { ways: { [channel]: Ich < 0 ? way.reverse() : way } };
      },
    },
    ...throughWell("drain", IBD),
    ...throughWell("source", state.IBS),
  ];
}

export function flowsOf(state: State, places = placesOf(state)): Flow[] {
  switch (state.simulation) {
    case "crystal":
      return inBar(state, places);
    case "junction":
      // Its carriers stand for the current themselves.
      return [];
    case "bipolar":
      return inBipolar(state);
    case "mosfet":
      return inMosfet(state);
  }
}
