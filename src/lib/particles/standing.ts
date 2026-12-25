import type { BipolarState } from "~/lib/bipolar/state";
import type { CrystalState } from "~/lib/crystal/state";
import type { State } from "~/lib/device";
import type { JunctionState } from "~/lib/junction/state";
import type { MosfetState } from "~/lib/mosfet/state";
import { placesOf, type Places } from "~/lib/places";
import type { Region } from "~/lib/profile";

import { inRegion, type Kind, onDevice, type Spot } from "./spot";

/** Carriers of one kind that stand in one region */
export interface Group {
  name: string;
  kind: Kind;
  /** How many: a fraction is rounded up on the screen. */
  count: number;
  /** Where they spread: a region, or a part of the whole device */
  region: number | null;
  from: number;
  to: number;
  top: number;
  bottom: number;
  /** Through it they come and go. */
  door: Spot;
  /** Widths per second, to the right */
  drift: number;
  /** Beside its partner, the one with the same number in the other group */
  aside?: number;
}

/** By the logarithm: majorities and minorities differ by up to 10¹². `area`: how much room they have */
export const dots = (density: number, area: number) =>
  density > 0
    ? Math.max(
        1,
        area * Math.min(40, Math.max(1, 1.6 * (Math.log10(density) - 8))),
      )
    : 0;

const PLACES_OF_THE_MEAN = 32;

/** Mean of the logarithm over a region */
function meanDensities(
  { profile }: JunctionState | BipolarState,
  { from, to }: Region,
) {
  const places = Float64Array.from(
    { length: PLACES_OF_THE_MEAN },
    (_, i) => from + ((i + 0.5) / PLACES_OF_THE_MEAN) * (to - from),
  );
  const { n, p } = profile(places);
  const mean = (densities: Float64Array) =>
    Math.exp(
      densities.reduce((sum, density) => sum + Math.log(density), 0) /
        PLACES_OF_THE_MEAN,
    );
  return { electron: mean(n), hole: mean(p) };
}

const UPRIGHT = { top: 0.12, bottom: 0.88 };
const WHOLE = { from: 0, to: 1, ...UPRIGHT, drift: 0 };

/** Electrons to the right of their holes, holes to the left of their electrons */
const ASIDE = 0.012;

/** Widths per second at a velocity in cm/s */
const driftAt = (v: number) =>
  Math.abs(v) < 1
    ? 0
    : Math.sign(v) * 0.018 * Math.log10(1 + Math.abs(v) / 100);

function inBar({ values }: CrystalState): Group[] {
  const { n0, p0, vn, vp } = values;
  // Pairs and impurities bring them; no door is used.
  const door = onDevice(0, 0.5);
  return [
    {
      ...WHOLE,
      name: "electrons",
      kind: "electron",
      region: 0,
      count: dots(n0!, 1),
      door,
      drift: driftAt(-vn!),
      aside: ASIDE,
    },
    {
      ...WHOLE,
      name: "holes",
      kind: "hole",
      region: 0,
      count: dots(p0!, 1),
      door,
      drift: driftAt(vp!),
      aside: -ASIDE,
    },
  ];
}

const LEFT = onDevice(0, 0.5);
const RIGHT = onDevice(1, 0.5);

function inJunction(state: JunctionState, { regions }: Places): Group[] {
  const width = (region: number) => regions[region].u1 - regions[region].u0;
  const inN = meanDensities(state, regions[2]);
  const { metal } = state.settings;
  const nRegion: Group[] = [
    {
      ...WHOLE,
      name: "n: electrons",
      kind: "electron",
      region: 2,
      count: dots(inN.electron, width(2) + 0.3),
      door: RIGHT,
    },
    {
      ...WHOLE,
      name: "n: holes",
      kind: "hole",
      region: 2,
      count: dots(inN.hole, 0.6),
      door: metal ? inRegion(1, 0, 0.5) : LEFT,
    },
  ];
  if (metal) return nRegion;
  const inP = meanDensities(state, regions[0]);
  return [
    {
      ...WHOLE,
      name: "p: holes",
      kind: "hole",
      region: 0,
      count: dots(inP.hole, width(0) + 0.3),
      door: LEFT,
    },
    {
      ...WHOLE,
      name: "p: electrons",
      kind: "electron",
      region: 0,
      count: dots(inP.electron, 0.6),
      door: RIGHT,
    },
    ...nRegion,
  ];
}

/** The contact of the base, below its middle */
export const BASE_CONTACT = inRegion(2, 0.5, 1);
const NARROWEST_BASE = 0.005;

/** Majorities of emitter and collector, and those of the base */
export const kindsOf = ({ settings }: BipolarState): readonly [Kind, Kind] =>
  settings.type === "npn" ? ["electron", "hole"] : ["hole", "electron"];

function inBipolar(state: BipolarState, { regions }: Places): Group[] {
  const [major, minor] = kindsOf(state);
  const { u0, u1 } = regions[2];
  const outer = (name: string, region: number, door: Spot): Group[] => {
    const density = meanDensities(state, regions[region])[major];
    return [
      {
        ...WHOLE,
        name: `${name}: majorities`,
        kind: major,
        region,
        count: dots(density, name === "emitter" ? 0.6 : 0.5),
        door,
      },
      {
        ...WHOLE,
        name: `${name}: minorities`,
        kind: minor,
        region,
        count: 1,
        door,
      },
    ];
  };
  const isBaseSeen = u1 - u0 >= NARROWEST_BASE;
  return [
    ...outer("emitter", 0, LEFT),
    {
      ...WHOLE,
      name: "base: majorities",
      kind: minor,
      region: 2,
      count: isBaseSeen
        ? dots(meanDensities(state, regions[2])[minor], 0.5)
        : 0,
      bottom: 0.8,
      door: BASE_CONTACT,
    },
    ...outer("collector", 4, RIGHT),
  ];
}

/** Contacts of source, drain and substrate */
const SURFACE = 1 / 3;
export const SOURCE_PAD = onDevice(0.09, SURFACE);
export const DRAIN_PAD = onDevice(0.91, SURFACE);
export const BULK = onDevice(0.5, 1);

function inMosfet({ settings, surface }: MosfetState): Group[] {
  const [channel, substrate]: Kind[] =
    settings.type === "nfet" ? ["electron", "hole"] : ["hole", "electron"];
  const well = { ...WHOLE, kind: channel, count: 7, top: 0.37, bottom: 0.62 };
  return [
    { ...well, name: "source", region: 0, door: SOURCE_PAD },
    { ...well, name: "drain", region: 2, door: DRAIN_PAD },
    {
      name: "substrate",
      kind: substrate,
      count: 9,
      region: null,
      from: 0.03,
      to: 0.97,
      top: 0.72,
      bottom: 0.95,
      door: BULK,
      drift: 0,
    },
    {
      name: "accumulation layer",
      kind: substrate,
      count: surface.state === "accumulation" ? 6 : 0,
      region: null,
      from: 0.2,
      to: 0.8,
      top: 0.37,
      bottom: 0.43,
      door: BULK,
      drift: 0,
    },
  ];
}

/** The same groups in the same order for every state of a device; only their numbers and the drift change. */
export function groupsOf(state: State, places = placesOf(state)): Group[] {
  switch (state.simulation) {
    case "crystal":
      return inBar(state);
    case "junction":
      return inJunction(state, places);
    case "bipolar":
      return inBipolar(state, places);
    case "mosfet":
      return inMosfet(state);
  }
}

/** What one dot stands for, cm⁻³: the density in the middle of the region with most dots of its kind */
export function dotScale(
  state: Exclude<State, MosfetState>,
): Record<Kind, number | null> {
  const places = placesOf(state);
  const groups = groupsOf(state, places);
  const of = (kind: Kind) => {
    const most = groups
      .filter((group) => group.kind === kind && group.count > 0)
      .reduce<Group | null>(
        (most, group) => (most && most.count >= group.count ? most : group),
        null,
      );
    if (!most) return null;
    const { from, to } = places.regions[most.region!];
    const { n, p } = state.profile([(from + to) / 2]);
    return (kind === "electron" ? n : p)[0] / most.count;
  };
  return { electron: of("electron"), hole: of("hole") };
}
