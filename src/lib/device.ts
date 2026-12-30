import type { Chart, Line } from "~/lib/chart";
import type { Constants } from "~/lib/constants";
import type { CrystalState } from "~/lib/crystal/state";
import type { BipolarState } from "~/lib/bipolar/state";
import type { JunctionState } from "~/lib/junction/state";
import type { MosfetState } from "~/lib/mosfet/state";
import type { Quantity } from "~/lib/quantities";
import type { SettingsOf, Simulation } from "~/lib/settings";
import type { Language } from "~/lib/language";

/**
 * A device at one moment, complete in itself: the steady state of its settings, or on the way to it
 * with stored charge. Pictures, numbers and texts take all they show from one of these.
 */
export interface StateOf {
  crystal: CrystalState;
  junction: JunctionState;
  bipolar: BipolarState;
  mosfet: MosfetState;
}
export type State = StateOf[Simulation];

/** By the keys of `quantities.json`; pnp and pFET as npn and nFET. What is not there means nothing here. */
export type Values = Readonly<Partial<Record<Quantity, number>>>;

/** What every state has. `Found` are the values as its simulation computes them: it says which are always there. */
export interface DeviceState<
  S extends Simulation,
  Case extends string,
  Found extends Values,
> {
  simulation: S;
  settings: SettingsOf[S];
  constants: Constants;
  case: Case;
  values: Readonly<Found> & Values;
  /** Main time of a change, s */
  tau: number;
}

export type Limit =
  | "solver"
  | "current"
  | "punch"
  | "doping"
  | "zener"
  | "breakdown"
  | "range"
  | "oxide"
  | "substrate";

/** A place on a slider where something begins; `name` is the key of its text. */
export interface Mark<S extends Simulation> {
  parameter: keyof SettingsOf[S];
  name: string;
  value: number;
}

/** The settings on their way from one change to the next */
export interface Glide<S extends Simulation> {
  from: SettingsOf[S];
  to: SettingsOf[S];
  tau: number;
  /** Nothing lags behind: each moment is a steady state. */
  isSteady: boolean;
  /** 0 at the beginning, 1 from 6 tau on */
  share(t: number): number;
  at(t: number): SettingsOf[S];
}

/** What runs after a change, computed when it begins; `at` only looks it up. */
export interface Process<S extends Simulation> {
  duration: number;
  at(t: number): StateOf[S];
  /** Until the stored charge is used up, s */
  storage?: number;
  /** Until a tenth of the reverse current is left that flowed off with it, s: t_rr (p. 166) */
  recovery?: number;
  /** Current density over time for the chart, where it tells something */
  current?: Line;
}

/** One simulation as the rest of the app knows it */
export interface Device<S extends Simulation> {
  /** The steady state. Below a millisecond: map, limits and curves call it by the thousand. */
  solve(settings: SettingsOf[S], constants: Constants): StateOf[S];
  /** All that hold, in their order */
  hints(state: StateOf[S]): readonly string[];
  /** The two on the card */
  hintsOnCard(state: StateOf[S]): readonly string[];
  /** All that forbid this state, the one to name first */
  limits(state: StateOf[S]): readonly Limit[];
  marks(state: StateOf[S]): readonly Mark<S>[];
  /** Holds charge that nature needs the main time for, to bring or to remove: pairs, minorities, a channel */
  stores(state: StateOf[S]): boolean;
  /** In the order of the menu, the first is the default */
  charts: Readonly<
    Record<
      string,
      (
        state: StateOf[S],
        options: { language: Language; log: boolean },
      ) => Chart
    >
  >;
  /** Without it a change is the steady state of the settings on their way. */
  begin?(shown: StateOf[S], glide: Glide<S>): Process<S>;
}
