import type { BipolarState } from "~/lib/bipolar/state";
import { clamp } from "~/lib/clamp";
import type { CrystalState } from "~/lib/crystal/state";
import type { State } from "~/lib/device";
import type { JunctionState } from "~/lib/junction/state";
import { isLit } from "~/lib/light";
import type { MosfetState } from "~/lib/mosfet/state";

/** How strongly a part of the current is seen */
export interface Current {
  name: string;
  count: number;
  /** For each one so many passes per second */
  rate: number;
}

/** For a current density in A/cm² */
const passing = (j: number, { j0 = 1e-12, perDecade = 1.1, most = 14 } = {}) =>
  Math.abs(j) > j0
    ? Math.min(most, perDecade * Math.log10(Math.abs(j) / j0))
    : 0;

const RATE = 0.3;

/** By the logarithm: beside the injected holes nobody would see the electrons. */
function inJunction({
  settings,
  values,
  light,
  jn,
  jTh,
}: JunctionState): Current[] {
  const { metal } = settings;
  const { jpS, jRLZ, jT, jBR, jph } = values;
  const generated = [jRLZ, jn, jpS].reduce(
    (sum, j) => sum + Math.max(0, -j),
    0,
  );
  const tunnel = { j0: 1e-9, perDecade: 1.4 };

  // What flows to a metal is one current, whose parts share its carriers.
  const all = Math.abs(jTh) + Math.abs(jpS) + Math.abs(jRLZ);
  const countOf = (j: number, options = {}) => {
    if (!(j > 0)) return 0;
    return metal ? passing(all) * (j / all) : passing(j, options);
  };

  const counts = {
    "electrons injected into p": countOf(jn),
    "over the barrier": countOf(Math.abs(jTh)),
    "holes injected into n": countOf(jpS),
    "recombination in the depletion zone": countOf(jRLZ, {
      perDecade: 0.8,
      most: 6,
    }),
    tunnel: passing(Math.max(0, jT), tunnel),
    "tunnel backwards": passing(Math.min(0, jT), tunnel),
    "generation in the depletion zone":
      settings.U < 0 ? countOf(generated, { perDecade: 0.6, most: 4 }) : 0,
    breakdown: passing(jBR, { j0: 1e-9, perDecade: 1.6 }),
    "light pairs": light ? passing(jph, tunnel) : 0,
  };
  return Object.entries(counts).map(([name, count]) => ({
    name,
    count,
    rate: name === "over the barrier" ? 0.4 : RATE,
  }));
}

/** Where the drift carries the pairs of the light until they recombine, widths */
export const shiftOf = ({ ambipolar, settings }: CrystalState) =>
  Math.sign(ambipolar) * clamp(settings.U / 40, -0.25, 0.25);

function inBar(state: CrystalState): Current[] {
  const { values, excessMax } = state;
  if (!(values.n0 > 0)) return [];
  const lit = isLit(state) && excessMax > 0;
  return [
    { name: "thermal pairs", count: 1, rate: 0.08 },
    {
      name: "light pairs",
      count: lit ? clamp(1.2 * Math.log10(excessMax / 1e8), 1, 10) : 0,
      rate: 0.35,
    },
  ];
}

/** Injecting is the junction with the higher voltage; from there `reached` of the carriers arrive at the other one. */
export function injectionOf({ values, UjBE, UjBC }: BipolarState) {
  const isInverse = UjBC > UjBE;
  const [injected, arriving] = isInverse
    ? [values.jnC, values.jnE]
    : [values.jnE, values.jnC];
  return {
    isInverse,
    /** None where the junction blocks: then it draws carriers out of the base. */
    j: Math.max(0, isInverse ? -injected : injected),
    reached: clamp(arriving / injected || 0),
    /** Voltage of the junction that does not inject */
    other: isInverse ? UjBE : UjBC,
  };
}

/** So many recombine in the picture, or one would not see it. */
export const LEAST_RECOMBINING = 0.05;

function inBipolar(state: BipolarState): Current[] {
  if (state.case === "punch")
    return [{ name: "punch-through", count: 12, rate: 0.6 }];
  const { j, other } = injectionOf(state);
  const count = clamp(4 * Math.log10(j / 1e-9) || 0, 0, 35);
  return [
    { name: "through the base", count, rate: 0.35 },
    {
      name: "base current into the injecting region",
      count: count > 0 ? 1 : 0,
      rate: 0.12,
    },
    {
      name: "generation at the blocking junction",
      count: other < 0 ? 1 : 0,
      rate: 0.1,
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

function inMosfet({ values, IBS }: MosfetState): Current[] {
  const { Ich, IBD } = values;
  const countOf = (current: number) =>
    current > 1e-13 ? Math.min(10, 1.5 * Math.log10(current / 1e-14)) : 0;
  const along = clamp(2.2 * Math.log10(Math.abs(Ich) / 1e-12), 0, 16);
  return [
    { name: "channel", count: along, rate: RATE },
    { name: "drain diode reverse", count: countOf(-IBD), rate: RATE },
    { name: "drain diode forward", count: countOf(IBD), rate: RATE },
    { name: "source diode reverse", count: countOf(-IBS), rate: RATE },
    { name: "source diode forward", count: countOf(IBS), rate: RATE },
  ];
}

export function currentsOf(state: State): Current[] {
  switch (state.simulation) {
    case "crystal":
      return inBar(state);
    case "junction":
      return inJunction(state);
    case "bipolar":
      return inBipolar(state);
    case "mosfet":
      return inMosfet(state);
  }
}
