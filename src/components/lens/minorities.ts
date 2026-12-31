import { areaTo, curve, type Way } from "~/components/canvas/lines";
import type { Paper } from "~/components/canvas/paper";
import { ticks } from "~/components/canvas/ticks";
import type { StateOf } from "~/lib/device";
import { trimmed } from "~/lib/numbers";
import { type Places, placesOf } from "~/lib/places";
import { largestIn, type MinorityLine, minorityLines } from "~/lib/stored";

import { drawHead } from "../device/frame";
import {
  createSheet,
  drawEdges,
  drawGrid,
  edgesOf,
  heightAt,
  scaleOver,
} from "./sheet";
import { layersOf, type View } from "./view";

type Stored = StateOf["junction" | "bipolar"];

/** Of the weakest doping: an axis for fewer minorities would show what nobody could notice as if it were much. */
const LEAST = 1e-3;
const ROOM_ABOVE = 1.1;

const COLOURS = { n: "kind-ue-border", p: "kind-pr-border" } as const;
/** In the p region, and in the n region */
const NAMES = { n: "n_p", p: "p_n" } as const;

const weakestDoping = (state: Stored) =>
  state.simulation === "junction"
    ? Math.min(
        state.settings.ND,
        state.settings.metal ? Infinity : state.settings.NA,
      )
    : Math.min(state.settings.NB, state.settings.NC);

const largestOf = (state: Stored, lines: readonly MinorityLine[]) =>
  Math.max(
    largestIn(lines),
    state.began?.most ?? 0,
    LEAST * weakestDoping(state),
  );

/** On a linear axis: straight through a short base, and what lies below is the stored charge (p. 166 and 206). */
export function drawMinorities(paper: Paper, view: View<Stored>) {
  const { state, head } = view;
  const { width, context, ink } = paper;
  const sheet = createSheet(paper, view);
  const { area } = sheet;
  sheet.titleAbove("axis.minorities");
  sheet.titleBelow("axis.position");

  const layers = layersOf(view, (state) => {
    const lines = minorityLines(state);
    return { lines, places: placesOf(state), most: largestOf(state, lines) };
  });
  const now = layers.at(-1)!;
  const most = Math.max(...layers.map(({ most }) => most));
  const scale = scaleOver(0, ROOM_ABOVE * most, area);
  const wayOf = ({ x, density }: MinorityLine, { uOf }: Places): Way => ({
    x: x.map((x) => uOf(x) * width),
    y: density.map(scale.y),
  });

  const marks = ticks(0, scale.to, { length: area.bottom - area.top });
  drawGrid(paper, marks.map(scale.y));
  drawEdges(paper, edgesOf(now.places));
  drawHead(paper, head);

  const ways = now.lines.map((line) => ({
    ...line,
    way: wayOf(line, now.places),
  }));
  context.save();
  context.beginPath();
  context.rect(0, area.top, width, area.bottom - area.top + 1);
  context.clip();
  for (const { carrier, way } of ways)
    areaTo(paper, way, area.bottom, ink(COLOURS[carrier], 0.18));
  const { regions } = now.places;
  const isMinorityAt = (carrier: "n" | "p", x: number) =>
    regions.some(
      ({ kind, from, to }) =>
        kind === (carrier === "n" ? "p" : "n") && x >= from && x <= to,
    );
  // A wider zone, or in place of a shorter base the collector, has taken a part of it.
  const began = (state.began?.lines ?? [])
    .map(({ x, ...line }) => {
      const left = Array.from(x, (_, i) => i).filter((i) =>
        isMinorityAt(line.carrier, x[i]),
      );
      return wayOf(
        {
          ...line,
          x: Float64Array.from(left, (i) => x[i]),
          density: Float64Array.from(left, (i) => line.density[i]),
        },
        now.places,
      );
    })
    .filter(({ x }) => x.length > 1);
  for (const way of began)
    curve(paper, way, {
      colour: ink("muted-foreground"),
      width: 1.5,
      dash: [2, 3],
    });
  for (const { lines, places, colour, dash, thick } of layers)
    for (const line of lines)
      curve(paper, wayOf(line, places), {
        colour: ink(colour ?? COLOURS[line.carrier]),
        width: thick,
        dash,
      });
  context.restore();

  const all = [...ways.map(({ way }) => way), ...began];
  /** Above the line or below it, where it has room */
  const beside = (way: Way) => {
    const [from, to] = [way.x[0], way.x[way.x.length - 1]];
    return [0.08, 0.3, 0.5, 0.7, 0.9].flatMap((share) => {
      const x = from + share * (to - from);
      const y = heightAt(way, x);
      return [y - 7, y + 17]
        .filter((y) => y > area.top + 8 && y < area.bottom - 2)
        .map((y) => ({ x: x - 6, y }));
    });
  };
  for (const { carrier, way } of ways)
    sheet.name(NAMES[carrier], {
      style: "symbol",
      colour: "foreground",
      lines: all,
      at: beside(way),
      within: [way.x[0], way.x[way.x.length - 1]],
    });
  const highest = began.toSorted(
    (a, b) => Math.min(...Array.from(a.y)) - Math.min(...Array.from(b.y)),
  )[0];
  if (highest)
    sheet.name("t = 0", {
      style: "name",
      lines: all,
      at: beside(highest),
    });
  sheet.numbers(
    marks.map((density) => ({ text: trimmed(density), y: scale.y(density) })),
    { lines: all },
  );
  sheet.writeTitles();
}
