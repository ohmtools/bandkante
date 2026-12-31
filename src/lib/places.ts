import type { BipolarState } from "~/lib/bipolar/state";
import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import type { JunctionState } from "~/lib/junction/state";
import type { MosfetState } from "~/lib/mosfet/state";
import type { ChargeBlock, Region } from "~/lib/profile";
import type { SettingsOf } from "~/lib/settings";

/** From one edge to the other on the screen: 0 at the left edge of the device, 1 at the right one */
export interface Span {
  u0: number;
  u1: number;
}

/** Where the parts of a device stand on the screen */
export interface Places {
  regions: readonly (Region & Span)[];
  blocks: readonly (ChargeBlock & Span)[];
  /** Middle of the name of the effect */
  effect: number;
  /** Middle of the lamp and what its light reaches, while it is on */
  lamp: number | null;
  lit: Span | null;
  /** Of a place in cm, and back */
  uOf(x: number): number;
  xOf(u: number): number;
}

/** Metallurgical junction of the pn junction, and the one between emitter and base */
export const JUNCTION = 0.42;
const EMITTER = 0.24;
/** Source and drain, each */
export const WELL = 0.2;
/** Height of the surface of the MOSFET's semiconductor, from the upper edge */
export const SURFACE = 1 / 3;

/** Width of a depletion zone, far too wide: `width` where the barrier is `usual` */
const drawnZone = (barrier: number, width: number, usual: number) =>
  clamp(width * Math.sqrt(Math.max(barrier, 0) / usual), 0.012, 0.34);

function edgesOfJunction({ regions, settings, values }: JunctionState) {
  const zone = regions[1];
  const drawn = drawnZone(values.UD - values.Uj, 0.12, 0.73);
  const left = (drawn * (settings.Wp - zone.from)) / (zone.to - zone.from);
  return [0, JUNCTION - left, JUNCTION - left + drawn, 1];
}

/** cm: between them a base is drawn from narrow to wide. */
const NARROW_BASE = 0.05e-4;
const WIDE_BASE = 20e-4;

function edgesOfBipolar(state: BipolarState) {
  const { regions, settings, values } = state;
  const { WE, WB } = settings;
  const [emitter, zoneBE, base, zoneBC] = regions;
  const width =
    0.12 +
    0.24 *
      clamp(
        Math.log(WB / NARROW_BASE) / Math.log(WIDE_BASE / NARROW_BASE),
        0,
        1,
      );

  const inEmitter = WE - emitter.to;
  const inCollector = zoneBC.to - WE - WB;
  const { bBE, bBC } = values;
  const drawnBE = drawnZone(state.UDBE - state.UjBE, 0.06, 0.93);
  const drawnBC = drawnZone(state.UDBC - state.UjBC, 0.06, 0.72);
  const shareBE = bBE / (inEmitter + bBE);
  const shareBC = bBC / (inCollector + bBC);

  const start = Math.max(0.02, EMITTER - drawnBE * (1 - shareBE));
  const end = EMITTER + width + drawnBC * (1 - shareBC);
  const neutral = base.to - base.from;
  if (neutral <= 0) {
    const share = (zoneBE.to - zoneBE.from) / (zoneBC.to - zoneBE.from);
    const least = 0.005;
    const meeting = clamp(
      start + share * (end - start),
      start + least,
      end - least,
    );
    return [0, start, meeting, meeting, end, 1];
  }
  const kept = width * Math.max(0.15, (0.5 * neutral) / WB);
  const [left, right] = [drawnBE * shareBE, drawnBC * shareBC];
  const shrunk = Math.min(1, (width - kept) / (left + right));
  return [
    0,
    start,
    EMITTER + left * shrunk,
    EMITTER + width - right * shrunk,
    end,
    1,
  ];
}

function regionsOfMosfet({ type, L }: SettingsOf["mosfet"]): Region[] {
  const [well, channel] =
    type === "nfet" ? (["n", "p"] as const) : (["p", "n"] as const);
  return [
    { kind: well, from: -0.25 * L, to: 0 },
    { kind: channel, from: 0, to: L },
    { kind: well, from: L, to: 1.25 * L },
  ];
}

/** How deep the depletion zone of a MOSFET is drawn, in shares of the height below the surface */
export function zoneInMosfet({ settings, along }: MosfetState) {
  const { NA, UDS, UBS } = settings;
  /** A zone gets shallower with the doping, but by so little that it stays in the picture (p. 321). */
  const byDoping = (NA / 1e17) ** -0.1;
  const [atSource, atDrain] = along([0, 1]).zone.map(
    (deep) => 2.99e4 * deep * (NA / 1e17) ** 0.4,
  );
  /** The more, the more its diode is blocked (p. 266, 301) */
  const widerBy = (share: number, blocked: number) =>
    share * Math.sqrt(Math.max(0, blocked)) * byDoping;
  return {
    byDoping,
    /** At the ends of the gate */
    dS: atSource,
    dD: atDrain + widerBy(0.08, UDS) * Math.min(1, atDrain / 0.42),
    /** Below source and drain, from their lower edges on */
    belowSource: widerBy(0.04, -UBS),
    belowDrain: widerBy(0.04, UDS - UBS),
  };
}

const edgesOf = (state: State): number[] => {
  switch (state.simulation) {
    case "crystal":
      return [0, 1];
    case "junction":
      return edgesOfJunction(state);
    case "bipolar":
      return edgesOfBipolar(state);
    case "mosfet":
      return [0, WELL, 1 - WELL, 1];
  }
};

const middle = ({ u0, u1 }: Span) => (u0 + u1) / 2;

function effectAt(state: State, regions: readonly Span[]) {
  switch (state.simulation) {
    case "crystal":
      return 0.5;
    case "junction":
      return middle(regions[1]);
    case "bipolar":
      return middle(regions[2]);
    case "mosfet":
      return 0.16;
  }
}

/** Below it a cone could not be seen in a narrow depletion zone. */
const LEAST_LIT = 0.01;

function litOf(state: State, uOf: (x: number) => number) {
  if (!("light" in state && state.light)) return { lamp: null, lit: null };
  const { from, to } = state.light;
  const { regions, settings } = state;
  const lamp = uOf(settings.lamp * regions[regions.length - 1].to);
  return {
    lamp,
    lit: {
      u0: Math.max(0, Math.min(uOf(from), lamp - LEAST_LIT)),
      u1: Math.min(1, Math.max(uOf(to), lamp + LEAST_LIT)),
    },
  };
}

export function placesOf(state: State): Places {
  const edges = edgesOf(state);
  const inCm =
    state.simulation === "mosfet"
      ? regionsOfMosfet(state.settings)
      : state.regions;
  const regions = inCm.map((region, i) => ({
    ...region,
    u0: edges[i],
    u1: edges[i + 1],
  }));

  // Between two edges the place grows evenly.
  const uOf = (x: number) => {
    const { from, to, u0, u1 } =
      regions.find((region) => x < region.to) ?? regions[regions.length - 1];
    return clamp(u0 + ((x - from) / (to - from)) * (u1 - u0), 0, 1);
  };
  const xOf = (u: number) => {
    const { from, to, u0, u1 } =
      regions.find((region) => u < region.u1) ?? regions[regions.length - 1];
    return clamp(from + ((u - u0) / (u1 - u0)) * (to - from), from, to);
  };

  const blocks = state.simulation === "mosfet" ? [] : state.blocks;
  return {
    regions,
    blocks: blocks.map((block) => ({
      ...block,
      u0: uOf(block.from),
      u1: uOf(block.to),
    })),
    effect: clamp(effectAt(state, regions), 0.15, 0.85),
    ...litOf(state, uOf),
    uOf,
    xOf,
  };
}
