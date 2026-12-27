import type { Paper, Sheet } from "~/components/canvas/paper";
import type { CrystalState } from "~/lib/crystal/state";
import type { Places } from "~/lib/places";

import type { LayeredState } from "../lens/view";

export interface Ion {
  x: number;
  y: number;
  kind: "donor" | "acceptor" | "neutral";
  /** In a depletion zone nothing hides its charge. */
  isBare: boolean;
}

const STEP = 18;
const RADIUS = 5;
const FAINT = 0.3;

/** Columns over the width, rows from `top` on, everywhere the same grid */
export function gridOf(width: number, top: number, bottom: number) {
  const from = (first: number, end: number) =>
    Array.from(
      { length: Math.max(0, Math.ceil((end - first) / STEP)) },
      (_, i) => first + i * STEP,
    );
  const rows = from(top, bottom);
  return from(STEP / 2, width).map((x) => ({ x, rows }));
}

/** The grid of a bar, also while it still is two crystals */
export const gridOfBar = ({ width, height }: Pick<Paper, "width" | "height">) =>
  gridOf(width, 11, height - 6);

/** Below it nobody would see which impurities are frozen. */
const LEAST_FROZEN = 0.02;
/** Spreads the frozen ones without a pattern. */
const GOLDEN = 0.618;

function impuritiesOf(state: CrystalState) {
  const { settings, ionised } = state;
  const isEmpty = state.case === "insulator";
  const kinds = [
    ...(settings.ND > 0 ? (["donor"] as const) : []),
    ...(settings.NA > 0 ? (["acceptor"] as const) : []),
  ];
  const frozen = 1 - ionised;
  let count = 0;
  return (): Ion["kind"] | undefined => {
    if (isEmpty || kinds.length === 0) return undefined;
    count++;
    return frozen > LEAST_FROZEN && (GOLDEN * count) % 1 < frozen
      ? "neutral"
      : kinds[(count - 1) % kinds.length];
  };
}

/** The impurities of a bar as far as they stand in the picture */
export function ionsInBar(
  state: LayeredState,
  { regions, blocks }: Places,
  { width, height }: Pick<Paper, "width" | "height">,
): Ion[] {
  const next =
    state.simulation === "crystal" ? impuritiesOf(state) : () => undefined;
  const kindAt = (u: number, kind: Places["regions"][number]["kind"]) => {
    if (state.simulation === "crystal") return next();
    if (kind === "p") return "acceptor";
    if (kind === "n") return "donor";
    const rho = blocks.find(({ u0, u1 }) => u >= u0 && u < u1)?.rho;
    return rho === undefined ? undefined : rho > 0 ? "donor" : "acceptor";
  };
  return gridOfBar({ width, height }).flatMap(({ x, rows }) => {
    const u = x / width;
    const region = regions.find(({ u1 }) => u < u1)!;
    if (x - region.u0 * width < 3 || region.kind === "metal") return [];
    return rows.flatMap((y): Ion[] => {
      const kind = kindAt(u, region.kind);
      return kind ? [{ x, y, kind, isBare: region.kind === "depletion" }] : [];
    });
  });
}

const COLOURS = {
  donor: "kind-pr-border",
  acceptor: "kind-ue-border",
  neutral: "ring",
} as const;

/** Hundreds of circles, which seldom change while a process runs */
export function drawIons(paper: Paper, ions: readonly Ion[]) {
  const key = ions.map(({ x, y, kind, isBare }) => [x, y, kind, isBare]).join();
  paper.keep(key, (sheet) => drawAll(sheet, ions));
}

/** A circle with its charge, or with the electron or hole that it holds */
function drawAll({ context, ink }: Sheet, ions: readonly Ion[]) {
  context.lineWidth = 1.2;
  context.setLineDash([]);
  for (const kind of ["donor", "acceptor", "neutral"] as const)
    for (const isBare of [false, true]) {
      const those = ions.filter(
        (ion) => ion.kind === kind && ion.isBare === isBare,
      );
      if (those.length === 0) continue;
      const colour = ink(COLOURS[kind], isBare ? 1 : FAINT);
      context.strokeStyle = colour;
      context.fillStyle = colour;
      context.beginPath();
      for (const { x, y } of those) {
        context.moveTo(x + RADIUS, y);
        context.arc(x, y, RADIUS, 0, 2 * Math.PI);
        if (kind === "neutral") continue;
        context.moveTo(x - 2.5, y);
        context.lineTo(x + 2.5, y);
        if (kind === "acceptor") continue;
        context.moveTo(x, y - 2.5);
        context.lineTo(x, y + 2.5);
      }
      context.stroke();
      if (kind !== "neutral") continue;
      context.beginPath();
      for (const { x, y } of those) {
        context.moveTo(x + 1.8, y);
        context.arc(x, y, 1.8, 0, 2 * Math.PI);
      }
      context.fill();
    }
}
