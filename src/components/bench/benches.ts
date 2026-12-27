import type { Parameter, Settings } from "~/lib/parameters";
import type { Region } from "~/lib/profile";
import type { Quantity } from "~/lib/quantities";
import type { Simulation } from "~/lib/settings";
import { type Span, WELL } from "~/lib/places";

export type Regions = readonly (Region & Span)[];

export interface HeadControl {
  parameter: Parameter;
  /** Kind of the region it dopes; pnp and pFET have the other one. */
  dopes?: "n" | "p";
  /** Stands in place of the name */
  title?: "lamp" | "contact";
}

/** A width of the device, with its handle at the edge that moves */
export interface Width {
  parameter: Parameter;
  /** Place of the handle from 0 to 1 */
  edgeOf: (regions: Regions) => number;
  /** 1: pulled to the right it gets wider */
  outwards: 1 | -1;
  isStrong?: boolean;
}

/** What stands below a part of the device */
export interface Dimension {
  spanOf: (regions: Regions) => Span;
  parameter?: Parameter;
  hasSymbol?: boolean;
  /** Computed: the width without the depletion zones */
  quantity?: Quantity;
  isStrong?: boolean;
}

export interface Bench {
  head: readonly HeadControl[];
  tiles: readonly ("material" | "tau0" | "type" | "NK")[];
  widths: readonly Width[];
  dimensions: readonly Dimension[];
  sources: readonly Parameter[];
  badges: readonly Quantity[];
}

const span = (u0: number, u1: number): Span => ({ u0, u1 });
const LEAST_BASE = 0.06;

export const BENCHES: { readonly [S in Simulation]: Bench } = {
  crystal: {
    head: [
      { parameter: "ND", dopes: "n" },
      { parameter: "light", title: "lamp" },
      { parameter: "NA", dopes: "p" },
    ],
    tiles: ["material", "tau0"],
    widths: [{ parameter: "length", edgeOf: () => 1, outwards: 1 }],
    dimensions: [
      { spanOf: () => span(0, 1), parameter: "length", hasSymbol: true },
    ],
    sources: ["U"],
    badges: ["sigma", "j"],
  },
  junction: {
    head: [
      { parameter: "NA", dopes: "p", title: "contact" },
      { parameter: "light", title: "lamp" },
      { parameter: "ND", dopes: "n" },
    ],
    tiles: ["material", "tau0"],
    widths: [
      { parameter: "Wp", edgeOf: () => 0, outwards: -1 },
      { parameter: "Wn", edgeOf: () => 1, outwards: 1 },
    ],
    dimensions: [
      { spanOf: ([p]) => p, parameter: "Wp" },
      { spanOf: ([, zone]) => zone, quantity: "w", isStrong: true },
      { spanOf: ([, , n]) => n, parameter: "Wn" },
    ],
    sources: ["U"],
    badges: ["j"],
  },
  bipolar: {
    head: [
      { parameter: "NE", dopes: "n" },
      { parameter: "NB", dopes: "p" },
      { parameter: "NC", dopes: "n" },
    ],
    tiles: ["type", "tau0"],
    widths: [
      { parameter: "WE", edgeOf: () => 0, outwards: -1 },
      {
        parameter: "WB",
        edgeOf: ([, , base]) => base.u1,
        outwards: 1,
        isStrong: true,
      },
      { parameter: "WC", edgeOf: () => 1, outwards: 1 },
    ],
    dimensions: [
      { spanOf: ([emitter]) => emitter, parameter: "WE" },
      {
        spanOf: ([, , { u0, u1 }]) => span(u0, Math.max(u1, u0 + LEAST_BASE)),
        parameter: "WB",
        hasSymbol: true,
        quantity: "wB",
        isStrong: true,
      },
      { spanOf: ([, , , , collector]) => collector, parameter: "WC" },
    ],
    sources: ["UBE", "UCE"],
    badges: ["jE", "jB", "jC"],
  },
  mosfet: {
    head: [{ parameter: "NA", dopes: "p" }, { parameter: "dox" }],
    tiles: ["type", "NK"],
    widths: [{ parameter: "L", edgeOf: () => 1 - WELL, outwards: 1 }],
    dimensions: [
      { spanOf: () => span(WELL, 1 - WELL), parameter: "L", hasSymbol: true },
    ],
    sources: ["UBS", "UDS"],
    badges: ["ID"],
  },
};

/** Metal has no doping and no width. */
export const isThere = (parameter: Parameter | undefined, settings: Settings) =>
  settings.metal !== true || (parameter !== "NA" && parameter !== "Wp");
