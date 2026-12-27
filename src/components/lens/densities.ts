import { curve, segments, type Way } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { decades } from "~/components/canvas/ticks";
import { clamp } from "~/lib/clamp";
import { powerOfTen } from "~/lib/numbers";
import type { Span as Part } from "~/lib/places";

import { drawHead } from "../device/frame";
import {
  createSheet,
  drawEdges,
  drawGrid,
  edgesOf,
  extentOf,
  heightAt,
  type Scale,
  scaleOver,
  type Sheet,
} from "./sheet";
import {
  evenFrom,
  type LayeredState,
  sampled,
  type Sampled,
  type View,
} from "./view";

const MOST_DECADES = 22;
/** As far as n_i may pull the axis down */
const MOST_WITH_NI = 30;
const LEAST_DECADES = 4;
/** Where nothing carries a current: only the axis */
const EMPTY = { from: -2, to: 20 };

/** Whole powers of ten, half a decade more than the densities */
function decadesOf(
  { from, to }: { from: number; to: number },
  ni: number,
  floor: number,
) {
  if (!(to > 0)) return EMPTY;
  const top = Math.ceil(Math.log10(Math.max(to, ni)) + 0.5);
  const below = (density: number) => Math.floor(Math.log10(density) - 0.5);
  const lowest = Math.max(below(from), top - MOST_DECADES, floor);
  const withNi = Math.max(Math.min(lowest, below(ni)), top - MOST_WITH_NI);
  return { from: Math.min(withNi, top - LEAST_DECADES), to: top };
}

type Length = Part & { name: string };

/** Diffusion lengths as they are drawn: from one place to another on the screen */
function lengthsOf(state: LayeredState): Length[] {
  const { places } = sampled(state);
  const { regions } = places;
  const { values } = state;
  switch (state.simulation) {
    case "crystal": {
      if (!state.light?.isStrongEnough) return [];
      const lamp = places.lamp!;
      const length = Math.min(0.5, state.L / state.settings.length);
      // It runs to the side that has room for all of it.
      const start = lamp + length > 1 ? lamp - length : lamp;
      return [{ name: "L", u0: start, u1: start + length }];
    }
    case "junction": {
      const [left, , right] = regions;
      const drawn = (L: number, { from, to, u0, u1 }: typeof left) =>
        Math.min(1, L / (to - from)) * (u1 - u0);
      const inN = {
        name: "L_p",
        u0: right.u0,
        u1: right.u0 + drawn(values.Lp!, right),
      };
      if (left.kind === "metal") return [inN];
      const start = left.u1 - drawn(values.Ln!, left);
      return [{ name: "L_n", u0: start, u1: left.u1 }, inN];
    }
    case "bipolar": {
      const base = regions[2];
      if (base.to <= base.from) return [];
      const share = values.Ln! / (base.to - base.from);
      const length = Math.min(0.6, share * (base.u1 - base.u0));
      const name = state.settings.type === "npn" ? "L_n" : "L_p";
      return [{ name, u0: base.u0, u1: base.u0 + length }];
    }
  }
}

function drawLengths(
  { paper, area, name }: Sheet,
  lengths: Length[],
  lines: readonly Way[],
) {
  const y = area.bottom - 4;
  for (const { name: symbol, u0, u1 } of lengths) {
    const [x0, x1] = [u0 * paper.width, u1 * paper.width];
    segments(
      paper,
      [
        [x0, y - 4, x0, y + 4],
        [x0, y, x1, y],
        [x1, y - 4, x1, y + 4],
      ],
      { colour: paper.ink("muted-foreground") },
    );
    name(symbol, {
      style: "symbol",
      lines,
      at: (
        [
          [1 / 2, -5],
          [1 / 4, -5],
          [3 / 4, -5],
          [1 / 2, 14],
        ] as const
      ).map(([share, by]) => ({ x: x0 + share * (x1 - x0) - 6, y: y + by })),
    });
  }
}

/** Farther from each other n and p stand between their lines, else outside, px. */
const FAR_APART = 34;

/** Each at the beginning of the first region with carriers where its line is in the picture */
function nameCarriers(
  { name, area, paper }: Sheet,
  regions: readonly (Part & { kind: string })[],
  n: Way,
  p: Way,
) {
  for (const [text, own, other] of [
    ["n", n, p],
    ["p", p, n],
  ] as const) {
    const region = regions
      .filter(({ kind }) => kind !== "metal" && kind !== "depletion")
      .find(({ u0 }) => {
        const y = heightAt(own, evenFrom(u0, 3) * paper.width);
        return y >= area.top && y <= area.bottom;
      });
    if (!region) continue;
    const x = evenFrom(region.u0) * paper.width + 6;
    const place = evenFrom(region.u0, 3) * paper.width;
    const [y, across] = [heightAt(own, place), heightAt(other, place)];
    const isUpper = y < across || (y === across && text === "n");
    const isBetween = Math.abs(y - across) > FAR_APART;
    const [above, below] = [y - 6, y + 16].map((y) =>
      clamp(y, area.top + 2, area.bottom),
    );
    name(text, {
      style: "symbol",
      colour: "foreground",
      lines: [n, p],
      // Nearer to the other line it would name that one.
      at: (isUpper === isBetween ? [below, above] : [above, below])
        .filter((at) => !(Math.abs(at - 4 - y) > Math.abs(at - 4 - across)))
        .map((y) => ({ x, y })),
    });
  }
}

/** n_i as a line; below the axis it stands at its lower end, with an arrow. Returns what writes its name. */
function drawIntrinsic({ paper, area, name }: Sheet, scale: Scale, ni: number) {
  const { width, ink } = paper;
  const exponent = Math.log10(ni);
  const isBelow = exponent < scale.from;
  const y = isBelow ? area.bottom : scale.y(exponent);
  segments(paper, [[0, y, width, y]], { colour: ink("ring"), dash: [2, 4] });
  const right = width - 40;
  return (lines: readonly Way[]) => {
    const look = { style: "symbol", align: "right", lines } as const;
    if (isBelow) {
      name("n_i", { ...look, at: [{ x: right - 12, y: y - 5 }] });
      name("↓", { ...look, style: "name", at: [{ x: right, y: y - 5 }] });
    } else
      name("n_i", {
        ...look,
        at: [right, right - 32].flatMap((x) =>
          [y - 5, y + 14].map((y) => ({ x, y })),
        ),
      });
  };
}

export function drawDensities(paper: Paper, view: View<LayeredState>) {
  const { state, shadows, head } = view;
  const { width, context, ink } = paper;
  const sheet = createSheet(paper, view);
  const { area } = sheet;
  sheet.titleAbove("axis.densities");
  sheet.titleBelow("axis.position");

  const now = sampled(state);
  const others = shadows.map(({ colour, state }) => ({
    colour,
    ...sampled(state),
  }));
  const ni = state.values.ni ?? 0;
  const there = [now, ...others]
    .flatMap(({ n, p }) => [n, p])
    .map((line) => line.filter((density) => density > 0));
  const { from, to } = decadesOf(
    extentOf(there),
    ni,
    state.simulation === "junction" ? 0 : -Infinity,
  );
  const scale = scaleOver(from, to, area);
  const length = area.bottom - area.top;
  const marks = decades(from, to, to - from > 12 ? 4 : 2, { length }).filter(
    (exponent) => ni > 0 || exponent >= 0,
  );
  drawGrid(paper, marks.map(scale.y));
  drawEdges(paper, edgesOf(now.places));
  drawHead(paper, head);
  const nameIntrinsic = ni > 0 && drawIntrinsic(sheet, scale, ni);

  const linesOf = ({ u, n, p }: Sampled) => {
    const x = u.map((u) => u * width);
    return [n, p].map((densities): Way => ({
      x,
      y: densities.map((one) => (one > 0 ? scale.y(Math.log10(one)) : NaN)),
    }));
  };
  const [n, p] = linesOf(now);
  context.save();
  context.beginPath();
  context.rect(0, area.top, width, length);
  context.clip();
  for (const { colour, ...other } of others)
    for (const line of linesOf(other))
      curve(paper, line, { colour: ink(colour), width: 1.5 });
  curve(paper, n, { colour: ink("kind-ue-border") });
  curve(paper, p, { colour: ink("kind-pr-border") });
  context.restore();

  // After the curves, or they would run over it
  if (nameIntrinsic) nameIntrinsic([n, p]);
  nameCarriers(sheet, now.places.regions, n, p);
  drawLengths(sheet, lengthsOf(state), [n, p]);
  sheet.numbers(
    marks.map((exponent) => ({
      text: powerOfTen(exponent),
      y: scale.y(exponent),
    })),
    { lines: [n, p] },
  );
  sheet.writeTitles();
}
