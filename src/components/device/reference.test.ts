import { describe, expect, it } from "vitest";

import {
  type Drawing,
  recording,
  type Text,
} from "~/components/canvas/testing";
import { placesOf } from "~/lib/places";
import type { Simulation } from "~/lib/settings";

import { expectClose, reference } from "../../../test/reference";
import { type Given, stateWith } from "../lens/testing";
import { drawDevice, drawOnDevice } from "./draw";
import { layoutOf } from "./mosfet";

type Counts = [faint: number, bare: number];

interface Expected {
  ions: Record<"acceptor" | "donor" | "neutral", Counts>;
  light?: { corners: [number, number][]; stops: [number, string][] };
  glow?: number;
  glowDrawn?: { radius: number; stops: [number, string][]; waves: number };
  wavelength?: { light: string } | null;
  length?: {
    from: number;
    to: number;
    broken: boolean;
    name: string;
    x: number;
    y: number;
  } | null;
  dS?: number;
  dD?: number;
  channel?: number[];
  oxide?: object;
  gate?: object;
  contacts?: object[];
  pinch?: number | null;
  cutX?: number;
  names?: Text[];
}

const cases = reference<
  Given,
  Expected,
  { sim: Simulation; size: [number, number] }
>("pictures-places").cases.filter(({ expected }) => expected.ions);

const COLOURS = {
  donor: "kind-pr-border",
  acceptor: "kind-ue-border",
  neutral: "ring",
};

/** Opacities to a tenth of a percent */
const rounded = (stops: [number, string][]) =>
  stops.map(([at, colour]) => [
    at,
    colour.replace(/[\d.]+(?= %)/, (share) =>
      String(Math.round(10 * Number(share)) / 10),
    ),
  ]);

const isRing = (way: [number, number][]) =>
  way.length > 20 &&
  Math.abs(Math.max(...way.map(([x]) => x)) - way[0][0]) < 0.01;

/** Circles of 1.2 px are ions. */
const ionsIn = ({ lines }: Drawing, colour: string): Counts =>
  [`${colour} 30 %`, colour].map(
    (ink) =>
      lines
        .filter((line) => line.width === 1.2 && line.colour === ink)
        .flatMap(({ ways }) => ways)
        .filter(isRing).length,
  ) as Counts;

describe("what stands where in the picture of the device", () => {
  it.each(cases)("$name", ({ sim, given, expected, size, tolerance }) => {
    const [width, height] = size;
    const state = stateWith(sim, given);
    const { paper, drawn } = recording(width, height);
    const head =
      state.simulation === "mosfet" ? 0.2 + 0.6 * state.settings.cut : null;
    drawDevice(paper, state);
    drawOnDevice(paper, { state, head, language: "de" });
    const drawing = drawn();
    // The voltages came after the reference; `voltages.test.ts` holds them.
    const texts = drawing.texts.filter(({ text }) => !/^(U_D|ψ_s$)/.test(text));
    const { areas, lines } = drawing;
    for (const kind of ["donor", "acceptor", "neutral"] as const)
      expect(ionsIn(drawing, COLOURS[kind]), kind).toEqual(expected.ions[kind]);

    if (sim !== "mosfet") {
      const { regions } = placesOf(state);
      const filled = areas.filter(
        ({ ways }) => ways[0].length === 5 && height === ways[0][2][1],
      );
      expect(filled.length).toBeGreaterThanOrEqual(
        regions.filter(({ kind }) => kind !== "depletion").length,
      );
    }

    const cone = areas.find(
      ({ stops }) =>
        stops?.[0][1].startsWith("warning") && stops[1][1] !== "warning 0 %",
    );
    if (expected.light) {
      expect(rounded(cone!.stops!)).toEqual(expected.light.stops);
      expectClose(cone!.ways[0].slice(0, 4), expected.light.corners, 0.01, 0.1);
    } else expect(cone).toBeUndefined();

    const glow = areas.find(({ stops }) => stops?.[1][1].endsWith(" 0 %"));
    if (expected.glowDrawn) {
      const { radius, stops, waves } = expected.glowDrawn;
      expect(glow!.box[2] - glow!.box[0]).toBeCloseTo(2 * radius);
      expect(rounded(glow!.stops!)).toEqual(stops);
      const shown = lines.filter(
        ({ width, colour }) => width === 1.5 && colour.startsWith("warning"),
      );
      expect(shown.flatMap(({ ways }) => ways)).toHaveLength(waves);
    } else expect(glow).toBeUndefined();

    if (expected.length) {
      const { from, to, name, x, y } = expected.length;
      const [written] = texts;
      expect(written.text).toBe(name);
      expectClose([written.x0, written.y], [x, y], 0.001, 0.1);
      const tip = areas.find(({ colour }) => colour === "muted-foreground")!;
      expect(tip.box[2]).toBeCloseTo(to, 1);
      const line = lines.find(({ colour }) => colour === "muted-foreground")!;
      expect(line.ways[0][0][0]).toBeCloseTo(from, 1);
      expect(line.ways.length > 2).toBe(expected.length.broken);
    } else if (sim === "bipolar") expect(texts).toEqual([]);

    if (state.simulation !== "mosfet") return;
    const layout = layoutOf(state, { width, height });
    for (const key of ["dS", "dD", "oxide", "gate", "contacts"] as const)
      expectClose(layout[key], expected[key], tolerance!, 0.001);
    expectClose(layout.pinch, expected.pinch, tolerance!, 0.001);
    expectClose(
      [0, 10, 20, 30, 40].map((i) => layout.channel[i]),
      expected.channel,
      tolerance!,
      0.01,
    );
    const cut = lines.find(({ colour }) => colour === "accent-red")!;
    expect(cut.ways[0][0][0]).toBeCloseTo(expected.cutX!);
    expect(
      texts.map(({ kind: _, ...text }: Text & { kind?: string }) => text),
    ).toEqual(
      expected.names!.map((text) => ({
        ...text,
        x0: expect.closeTo(text.x0, 0),
        x1: expect.closeTo(text.x1, 0),
        y: expect.closeTo(text.y, 1),
      })),
    );
  });
});
