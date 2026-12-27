import type { Dash } from "~/components/canvas/dashes";
import { recording } from "~/components/canvas/testing";
import { DEFAULTS } from "~/lib/constants";
import { solved } from "~/lib/devices";
import type { Lens } from "~/lib/lenses";
import { type Patch, settingsWith } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { drawLens } from "./draw";

export type Given = Patch;

export const stateWith = <S extends Simulation>(simulation: S, given: Given) =>
  solved(
    simulation,
    settingsWith(simulation, given) as SettingsOf[S],
    DEFAULTS,
  );

/** What a lens draws, with the colours of the shadows as the reference files name them */
export function drawnLens(
  simulation: Simulation,
  lens: Lens,
  given: Given,
  {
    size: [width, height] = [900, 290],
    shadows = [],
    dash = [],
    head = null,
  }: {
    size?: readonly [number, number];
    shadows?: readonly Given[];
    dash?: Dash;
    head?: number | null;
  } = {},
) {
  const { paper, drawn } = recording(width, height);
  const state = stateWith(simulation, given);
  drawLens(paper, lens, {
    state,
    shadows: shadows.map((given, i) => ({
      colour: (i ? `shadow ${i + 1}` : "shadow") as "ring",
      dash,
      state: stateWith(simulation, given),
    })),
    head: state.simulation === "mosfet" ? 0.2 + 0.6 * state.settings.cut : head,
    language: "de",
  });
  return { state, ...drawn() };
}
