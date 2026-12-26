import { curve, type Way } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { ticks } from "~/components/canvas/ticks";
import type { State } from "~/lib/device";
import { trimmed } from "~/lib/numbers";
import type { Carrier } from "~/lib/particles";

import { drawCarrier } from "../device/carriers";
import { drawOccupancy, insetOf } from "./occupancy";
import {
  areaOf,
  createSheet,
  drawEdges,
  drawGrid,
  drawHead,
  edgesOf,
  extentOf,
  heightAt,
  scaleOver,
  widened,
} from "./sheet";
import { evenFrom, type LayeredState, sampled, type View } from "./view";

/** Nearer to each other the two Fermi levels are one line, eV. */
const ONE_LEVEL = 1e-3;

/** The name of a band looks for room beside a title or where the band is less steep, in steps of px, */
const ASIDE = 12;
/** as far as this share of the width. */
const FARTHEST = 0.6;

const isOneLevel = (WFn: ArrayLike<number>, WFp: ArrayLike<number>) =>
  Array.from(WFn).every((W, i) => !(Math.abs(W - WFp[i]) >= ONE_LEVEL));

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

const impurityLevels = (state: State) =>
  state.simulation === "crystal"
    ? state.levels
    : { donor: null, acceptor: null };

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

  const others = shadows.map(({ colour, state }) => ({
    colour,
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
  for (const { colour, ...other } of others)
    for (const W of [other.WL, other.WV].map(wayOf(other)))
      curve(paper, W, { colour: ink(colour), width: 1.5 });

  const { donor, acceptor } = impurityLevels(state);
  const level = (
    W: Float64Array,
    colour: "kind-pr-border" | "kind-ue-border",
  ) => curve(paper, way(W), { colour: ink(colour), width: 1, dash: [2, 4] });
  if (donor !== null)
    level(
      now.WL.map((W) => W - donor),
      "kind-pr-border",
    );
  if (acceptor !== null)
    level(
      now.WV.map((W) => W + acceptor),
      "kind-ue-border",
    );
  const isOne = isOneLevel(now.WFn, now.WFp);
  for (const W of isOne ? [WFn] : [WFn, WFp])
    curve(paper, W, { colour: ink("kind-s-border"), dash: [6, 4] });
  for (const W of [WL, WV]) curve(paper, W, { colour: ink("foreground") });

  // Symbols: the bands at the left, the Fermi levels at the right
  const x0 = metal ? metal.u1 * width + 6 : left;
  const steps = Math.max(0, Math.floor((FARTHEST * width - x0) / ASIDE));
  const starts = Array.from({ length: steps + 1 }, (_, i) => x0 + i * ASIDE);
  for (const [text, band, other, ways] of [
    ["W_L", WL, WV, [-8, -20, -32, 18]],
    ["W_V", WV, WL, [18, 30, 42, -8]],
  ] as const)
    sheet.name(text, {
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
  const nameLevel = (
    text: string,
    level: Way,
    other: Way[],
    ways: [number, number],
  ) => {
    const own = heightAt(level, width - 50);
    sheet.name(text, {
      style: "symbol",
      align: "right",
      own,
      lines: [WL, WV, ...other],
      at: [width - 40, width - 72].flatMap((x) =>
        ways
          .map((by) => ({ x, y: own + by }))
          .filter(({ y }) => y > sheet.area.top + 8 && y < sheet.area.bottom),
      ),
    });
  };
  if (isOne) nameLevel("W_F", WFn, [], [-6, 16]);
  else {
    nameLevel("W_Fp", WFp, [WFn], [16, -6]);
    nameLevel("W_Fn", WFn, [WFp], [-6, 16]);
  }

  sheet.numbers(
    marks.map(({ W, y }) => ({ text: trimmed(W, 2), y })),
    { lines: [WL, WV, WFn, WFp] },
  );
  sheet.writeTitles();
  if (state.simulation === "crystal" && inset)
    drawOccupancy(sheet, state, inset);
}
