import { curve, type Way } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { ticks } from "~/components/canvas/ticks";
import type { State } from "~/lib/device";
import { trimmed } from "~/lib/numbers";
import type { Carrier } from "~/lib/particles";

import { drawCarrier } from "../device/carriers";
import { drawHead } from "../device/frame";
import { drawOccupancy, insetOf } from "./occupancy";
import {
  areaOf,
  createSheet,
  drawEdges,
  drawGrid,
  edgesOf,
  extentOf,
  heightAt,
  scaleOver,
  type Sheet,
  widened,
} from "./sheet";
import {
  evenFrom,
  hasOneLevel,
  type LayeredState,
  sampled,
  type View,
} from "./view";

/** The name of a band looks for room beside a title or where the band is less steep, in steps of px, */
const ASIDE = 12;
/** as far as this share of the width. */
const FARTHEST = 0.6;

type Bands<S extends State = LayeredState> = Pick<View<S>, "state" | "shadows">;
/** What moves on the bands in every frame */
export type OnBands<S extends State = LayeredState> = Bands<S> & {
  carriers: readonly Carrier[];
};

/** The energies from the lowest to the highest of all that is shown */
const scaleOf = (paper: Paper, { state, shadows }: Bands) => {
  const now = sampled(state);
  const others = shadows.map(({ state }) => sampled(state));
  const { from, to } = widened(
    extentOf([
      now.WL,
      now.WV,
      now.WFn,
      now.WFp,
      ...others.flatMap(({ WL, WV }) => [WL, WV]),
    ]),
    0.12,
  );
  return scaleOver(from, to, areaOf(paper));
};

/** Carriers on their bands, those of the lower half of the device farther away */
export function drawOnBands(paper: Paper, { carriers, ...bands }: OnBands) {
  const { u, ...now } = sampled(bands.state);
  const scale = scaleOf(paper, bands);
  const x = u.map((u) => u * paper.width);
  const [WL, WV] = [now.WL, now.WV].map((W): Way => ({ x, y: W.map(scale.y) }));
  for (const carrier of carriers) {
    const isElectron = carrier.kind === "electron";
    const x = carrier.u * paper.width;
    const y = heightAt(isElectron ? WL : WV, x);
    const away = 5 + 9 * carrier.v;
    if (!Number.isNaN(y))
      drawCarrier(paper, carrier, x, isElectron ? y - away : y + away, 6);
  }
}

/** At the left, from x0 on: each on its own side of its band, or where it still is nearer to it than to the other one */
function nameBands({ paper, name }: Sheet, WL: Way, WV: Way, x0: number) {
  const { width } = paper;
  const steps = Math.max(0, Math.floor((FARTHEST * width - x0) / ASIDE));
  const starts = Array.from({ length: steps + 1 }, (_, i) => x0 + i * ASIDE);
  for (const [text, band, other, ways] of [
    ["W_L", WL, WV, [-8, -20, -32, 18]],
    ["W_V", WV, WL, [18, 30, 42, -8]],
  ] as const)
    name(text, {
      style: "symbol",
      lines: [WL, WV],
      at: starts.flatMap((x) => {
        const place = evenFrom((x + 3) / width) * width;
        const [own, across] = [band, other].map((way) => heightAt(way, place));
        return ways
          .map((by) => ({ x, y: own + by }))
          .filter(({ y }) => Math.abs(y - 4 - own) < Math.abs(y - 4 - across));
      }),
    });
}

/** At the right, over or below its line */
function nameLevel(
  { paper, area, name }: Sheet,
  text: string,
  level: Way,
  ways: readonly [number, number],
  others: readonly Way[],
) {
  const own = heightAt(level, paper.width - 50);
  name(text, {
    style: "symbol",
    align: "right",
    own,
    lines: others,
    at: [paper.width - 40, paper.width - 72].flatMap((x) =>
      ways
        .map((by) => ({ x, y: own + by }))
        .filter(({ y }) => y > area.top + 8 && y < area.bottom),
    ),
  });
}

export function drawBands(paper: Paper, view: View<LayeredState>) {
  const { state, shadows, head } = view;
  const { width, ink } = paper;
  const sheet = createSheet(paper, view);
  const now = sampled(state);
  const { regions } = now.places;
  const metal = regions[0].kind === "metal" ? regions[0] : undefined;
  const inset = state.simulation === "crystal" ? insetOf(paper) : undefined;
  const left = inset ? inset.left + inset.width + 8 : 6;
  sheet.titleAbove("axis.energyLeft", left);
  sheet.titleBelow("axis.position");

  const others = shadows.map(({ colour, dash, state }) => ({
    colour,
    dash,
    ...sampled(state),
  }));
  const scale = scaleOf(paper, view);
  const { from, to } = scale;
  const wayOf = ({ u }: { u: Float64Array }) => {
    const x = u.map((u) => u * width);
    return (W: Float64Array): Way => ({ x, y: W.map(scale.y) });
  };
  const way = wayOf(now);
  const [WL, WV, WFn, WFp] = [now.WL, now.WV, now.WFn, now.WFp].map(way);

  const zero = now.WFn[0];
  const marks = ticks(from - zero, to - zero, {
    length: sheet.area.bottom - sheet.area.top,
  }).map((W) => ({ W, y: scale.y(W + zero) }));
  drawGrid(
    paper,
    marks.map(({ y }) => y),
  );
  drawEdges(paper, edgesOf(now.places));
  drawHead(paper, head);

  if (metal) {
    const top = scale.y(now.WFn[0]);
    paper.context.fillStyle = ink("ring", 0.3);
    paper.context.fillRect(0, top, metal.u1 * width, sheet.area.bottom - top);
  }
  for (const { colour, dash, ...other } of others)
    for (const W of [other.WL, other.WV].map(wayOf(other)))
      curve(paper, W, { colour: ink(colour), width: 1.5, dash });

  if (state.simulation === "crystal") {
    const { donor, acceptor } = state.levels;
    const look = { width: 1, dash: [2, 4] };
    if (donor !== null) {
      const W = now.WL.map((W) => W - donor);
      curve(paper, way(W), { ...look, colour: ink("kind-pr-border") });
    }
    if (acceptor !== null) {
      const W = now.WV.map((W) => W + acceptor);
      curve(paper, way(W), { ...look, colour: ink("kind-ue-border") });
    }
  }
  const isOne = hasOneLevel(now);
  for (const W of isOne ? [WFn] : [WFn, WFp])
    curve(paper, W, { colour: ink("kind-s-border"), dash: [6, 4] });
  for (const W of [WL, WV]) curve(paper, W, { colour: ink("foreground") });

  nameBands(sheet, WL, WV, metal ? metal.u1 * width + 6 : left);
  if (isOne) nameLevel(sheet, "W_F", WFn, [-6, 16], [WL, WV]);
  else {
    nameLevel(sheet, "W_Fp", WFp, [16, -6], [WL, WV, WFn]);
    nameLevel(sheet, "W_Fn", WFn, [-6, 16], [WL, WV, WFp]);
  }

  sheet.numbers(
    marks.map(({ W, y }) => ({ text: trimmed(W, 2), y })),
    { lines: [WL, WV, WFn, WFp] },
  );
  sheet.writeTitles();
  if (state.simulation === "crystal" && inset)
    drawOccupancy(sheet, state, inset);
}
