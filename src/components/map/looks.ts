import type { Token } from "~/components/canvas/paper";
import type { StateOf } from "~/lib/device";
import { NOT_SIMULATED } from "~/lib/map/cells";
import type { Simulation } from "~/lib/settings";

/** Fixed for each case, so that a colour means the same in every map */
export interface Look {
  token: Token;
  opacity: number;
  /** Each cell has its diagonal, too. */
  isStriped?: boolean;
}

const LOOKS = {
  neutral: ["ring", 0.22],
  breakdown: ["kind-pr-border", 0.3],
  strongBreakdown: ["kind-pr-border", 0.45],
  lime: ["kind-wf-border", 0.24],
  strongLime: ["kind-wf-border", 0.4],
  teal: ["kind-tu-border", 0.26],
  strongTeal: ["kind-tu-border", 0.48],
  violet: ["kind-s-border", 0.28],
  strongViolet: ["kind-s-border", 0.45],
  blue: ["kind-ue-border", 0.28],
  strongBlue: ["kind-ue-border", 0.45],
} as const satisfies Record<string, readonly [Token, number]>;

/** Areas that touch look different; two cases share a look only where they never meet. */
const LOOK_OF: {
  readonly [S in Simulation]: Readonly<
    Record<
      StateOf[S]["case"] | (S extends "crystal" ? "saturationGaAs" : never),
      keyof typeof LOOKS
    >
  >;
} = {
  crystal: {
    exhaustion: "neutral",
    photonWeak: "lime",
    insulator: "lime",
    weakInjection: "strongLime",
    saturation: "teal",
    saturationGaAs: "strongTeal",
    intrinsic: "strongTeal",
    freezeout: "violet",
    strongInjection: "strongViolet",
    ohm: "strongViolet",
    fieldLight: "blue",
    compensation: "strongBlue",
  },
  junction: {
    equilibrium: "neutral",
    zener: "breakdown",
    avalanche: "breakdown",
    thermal: "strongBreakdown",
    vanish: "lime",
    solar: "strongLime",
    ideal: "strongTeal",
    photodiode: "violet",
    recombination: "strongViolet",
    strong: "blue",
    schottky: "strongTeal",
    tunnel: "blue",
    reverse: "strongBlue",
  },
  bipolar: {
    active: "neutral",
    avalanche: "breakdown",
    punch: "breakdown",
    inverse: "lime",
    equilibrium: "strongTeal",
    cutoff: "violet",
    saturation: "strongBlue",
  },
  mosfet: {
    saturation: "neutral",
    subDiode: "breakdown",
    pinch: "lime",
    swapped: "teal",
    cutoff: "violet",
    triode: "strongBlue",
  },
};

const STRIPED = ["avalanche", "tunnel", "compensation"];

/** `undefined`: not simulated */
export function lookOf(simulation: Simulation, name: string): Look | undefined {
  if (name === NOT_SIMULATED) return undefined;
  const looks: Readonly<Record<string, keyof typeof LOOKS>> =
    LOOK_OF[simulation];
  const [token, opacity] = LOOKS[looks[name]];
  return { token, opacity, isStriped: STRIPED.includes(name) };
}
