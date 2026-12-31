import type { BipolarState } from "~/lib/bipolar/state";
import { clamp } from "~/lib/clamp";
import type { CrystalState } from "~/lib/crystal/state";
import type { State } from "~/lib/device";
import type { JunctionState } from "~/lib/junction/state";
import { isMirrored } from "~/lib/mirror";
import { mix } from "~/lib/mix";
import type { MosfetState } from "~/lib/mosfet/state";
import {
  placesOf,
  type Places,
  SURFACE,
  WELL,
  zoneInMosfet,
} from "~/lib/places";
import type { Region } from "~/lib/profile";

import {
  ACCUMULATION,
  CHANNEL,
  DRAIN,
  SOURCE,
  SUBSTRATE,
  SUBSTRATE_SPAN,
} from "./cells";
import { FINER } from "./finer";
import { type Field, fieldsOf, minoritiesFrom } from "./minorities";
import type { Kind } from "./spot";

/** Left of which share of the region this share of the carriers is */
export type Spread = (share: number) => number;

/** Carriers of one kind that stand in one cell */
export interface Group {
  name: string;
  kind: Kind;
  /** How many, each drawn as `FINER` dots */
  count: number;
  cell: number;
  top: number;
  /** Instead of `top` where that changes along the cell, `x` as a share of it */
  topAt?: (x: number) => number;
  bottom: number;
  /** In its cell, through it they come and go. */
  contact?: { x: number; v?: number };
  /** Widths per second, to the right */
  drift?: number;
  /** Minorities of a neutral region: at every moment as many as there are, and where they are */
  isStored?: boolean;
  /** The current itself: everybody of it is on the way to the other side. */
  isPassing?: boolean;
  /** So many places ahead they aim, or the current would leave them behind where they should be. */
  ahead?: number;
  /** Without it they stand evenly. */
  spread?: Spread;
  /** Share of those that go which recombine; the others leave through the junction. */
  recombining?: number;
}

/** By the logarithm: densities differ by up to 10¹². `area`: how much room they have */
export const dots = (density: number, area: number) =>
  density > 0
    ? Math.max(1, area * clamp(1.6 * (Math.log10(density) - 8), 1, 40))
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

/** By the root, so that one sees stored charge flow off, and still some of it at a tenth of a volt less */
const storedAmong = (majorities: number, { minorities }: Field) =>
  majorities * Math.sqrt(Math.min(1, minorities?.ratio ?? 0)) + Number.EPSILON;

/** Of the minorities that go: what recombines within a lifetime beside what the current `j`, A/cm², draws out */
function recombiningOf(
  { constants, settings }: JunctionState,
  { minorities }: Field,
  j: number,
) {
  if (!minorities) return 0;
  const lost = (constants.q * minorities.amount) / settings.tau0;
  return lost / (lost + Math.max(0, -j)) || 0;
}

const UPRIGHT = { top: 0.12, bottom: 0.88 };

/** Widths per second at a velocity in cm/s */
const driftAt = (v: number) =>
  Math.abs(v) < 1
    ? 0
    : Math.sign(v) * 0.018 * Math.log10(1 + Math.abs(v) / 100);

function inBar({ values }: CrystalState): Group[] {
  const { n0, p0, vn, vp } = values;
  const one = { ...UPRIGHT, cell: 0 };
  return [
    {
      ...one,
      name: "electrons",
      kind: "electron",
      count: dots(n0, 1),
      drift: driftAt(vn),
    },
    {
      ...one,
      name: "holes",
      kind: "hole",
      count: dots(p0, 1),
      drift: driftAt(vp),
    },
  ];
}

function inJunction(state: JunctionState, { regions }: Places): Group[] {
  const width = (region: number) => regions[region].u1 - regions[region].u0;
  const fields = fieldsOf(state);
  const inN = dots(meanDensities(state, regions[2]).electron, width(2) + 0.3);
  const { metal } = state.settings;
  const nRegion: Group[] = [
    {
      ...UPRIGHT,
      name: "n: electrons",
      kind: "electron",
      cell: 2,
      count: inN,
      contact: { x: 1 },
    },
    {
      ...UPRIGHT,
      name: "n: holes",
      kind: "hole",
      cell: 2,
      count: storedAmong(inN, fields[2]),
      spread: fields[2].minorities?.spread,
      isStored: true,
      recombining: recombiningOf(state, fields[2], state.values.jpS),
    },
  ];
  if (metal) return nRegion;
  const inP = dots(meanDensities(state, regions[0]).hole, width(0) + 0.3);
  return [
    {
      ...UPRIGHT,
      name: "p: holes",
      kind: "hole",
      cell: 0,
      count: inP,
      contact: { x: 0 },
    },
    {
      ...UPRIGHT,
      name: "p: electrons",
      kind: "electron",
      cell: 0,
      count: storedAmong(inP, fields[0]),
      spread: fields[0].minorities?.spread,
      isStored: true,
      recombining: recombiningOf(state, fields[0], state.jn),
    },
    ...nRegion,
  ];
}

const NARROWEST_BASE = 0.005;

/** Majorities of emitter, collector and channel, and those of base and substrate */
export const kindsOf = ({
  settings,
}: BipolarState | MosfetState): readonly [Kind, Kind] =>
  isMirrored(settings) ? ["hole", "electron"] : ["electron", "hole"];

function inBipolar(state: BipolarState, { regions }: Places): Group[] {
  const [major, minor] = kindsOf(state);
  const fields = fieldsOf(state);
  const outer = (name: string, region: number, x: number): Group[] => {
    const density = meanDensities(state, regions[region])[major];
    const count = dots(density, name === "emitter" ? 0.6 : 0.5);
    return [
      {
        ...UPRIGHT,
        name: `${name}: majorities`,
        kind: major,
        cell: region,
        count,
        contact: { x },
      },
      {
        ...UPRIGHT,
        name: `${name}: minorities`,
        kind: minor,
        cell: region,
        count: storedAmong(count, fields[region]),
        spread: fields[region].minorities?.spread,
        isStored: true,
      },
    ];
  };
  const base = { cell: 2, top: 0.12, bottom: 0.8 };
  const isBaseSeen = regions[2].u1 - regions[2].u0 >= NARROWEST_BASE;
  const inBase = isBaseSeen
    ? dots(meanDensities(state, regions[2])[minor], 0.5)
    : 0;
  return [
    ...outer("emitter", 0, 0),
    {
      ...base,
      name: "base: majorities",
      kind: minor,
      count: inBase,
      // Below its middle
      contact: { x: 0.5, v: 1 },
    },
    {
      ...base,
      name: "base: minorities",
      kind: major,
      count: isBaseSeen ? storedAmong(inBase, fields[2]) : 0,
      spread: fields[2].minorities?.spread,
      isStored: true,
      isPassing: true,
    },
    ...outer("collector", 4, 1),
  ];
}

const PLACES_ALONG = 32;
/** cm⁻²: so many below the oxide are drawn as `IN_CHANNEL`, others by the root as with stored minorities. */
const MANY = 2e13;
const IN_CHANNEL = 5;
/** cm⁻²: fewer are no channel. */
const FEWEST = 1e7;

/** The carriers of the channel: how many, and where */
function channelOf({ along, constants }: MosfetState) {
  const { QK } = along(
    Array.from({ length: PLACES_ALONG }, (_, i) => (i + 0.5) / PLACES_ALONG),
  );
  const { amount, spread } = minoritiesFrom(QK, QK, 1 / constants.q);
  const count = amount > FEWEST ? IN_CHANNEL * Math.sqrt(amount / MANY) : 0;
  return { count, spread };
}

export const CHANNEL_AT = { top: 0.35, bottom: 0.37 };

/** The majorities of the substrate, below the depletion zone: fewer where little room is left */
function substrateOf(state: MosfetState) {
  const { dS, dD, belowSource, belowDrain } = zoneInMosfet(state);
  const { u0, u1 } = SUBSTRATE_SPAN;
  const [top, bottom] = [0.72, 0.95];
  const down = (share: number) => share * (1 - SURFACE);
  const [atSource, atDrain] = [SURFACE + down(dS), SURFACE + down(dD)];
  /** Straight from each edge of the device to the end of the gate, and below the gate */
  const topAt = (x: number) => {
    const u = mix(u0, u1, x);
    const edge =
      u < WELL
        ? mix(top + down(belowSource), atSource, u / WELL)
        : u < 1 - WELL
          ? mix(atSource, atDrain, (u - WELL) / (1 - 2 * WELL))
          : mix(top + down(belowDrain), atDrain, (1 - u) / WELL);
    return clamp(edge, top, 0.93);
  };
  const room = Array.from(
    { length: PLACES_ALONG },
    (_, i) => bottom - topAt((i + 0.5) / PLACES_ALONG),
  );
  const { amount, spread } = minoritiesFrom(room, room, 1);
  return { top, topAt, bottom, spread, count: 9 * Math.min(1, amount / 0.2) };
}

function inMosfet(state: MosfetState): Group[] {
  const [channel, substrate] = kindsOf(state);
  const well = { kind: channel, count: 7, top: 0.37, bottom: 0.62 };
  return [
    {
      ...well,
      name: "source",
      cell: SOURCE,
      contact: { x: 0.45, v: SURFACE },
    },
    { ...well, name: "drain", cell: DRAIN, contact: { x: 0.55, v: SURFACE } },
    {
      ...CHANNEL_AT,
      ...channelOf(state),
      name: "channel",
      kind: channel,
      cell: CHANNEL,
      isStored: true,
      isPassing: true,
    },
    {
      name: "substrate",
      kind: substrate,
      ...substrateOf(state),
      cell: SUBSTRATE,
      contact: { x: 0.5, v: 1 },
    },
    {
      name: "accumulation layer",
      kind: substrate,
      count: state.surface.state === "accumulation" ? 6 : 0,
      cell: ACCUMULATION,
      top: 0.37,
      bottom: 0.43,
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
      .filter((group) => group.kind === kind && !group.isStored)
      .reduce<Group | null>(
        (most, group) => (most && most.count >= group.count ? most : group),
        null,
      );
    if (!most?.count) return null;
    const { from, to } = places.regions[most.cell];
    const { n, p } = state.profile([(from + to) / 2]);
    return (kind === "electron" ? n : p)[0] / (most.count * FINER);
  };
  return { electron: of("electron"), hole: of("hole") };
}
