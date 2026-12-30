import type { Constants } from "~/lib/constants";
import type { Device, Process, State, StateOf } from "~/lib/device";
import { DEVICES, solved } from "~/lib/devices";
import type { Line } from "~/lib/chart";
import { isLit } from "~/lib/light";
import { isSameValue, type Settings } from "~/lib/parameters";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { glideOf, LASTS, LIGHT } from "./glide";
import { glideTime, type Tempo } from "./tempo";

/** The last change and all that follows from it */
export interface Change {
  /** The steady state it leads to */
  end: State;
  /** Main time of the process, else of the device, s */
  tau: number;
  /** The same object as long as nothing changes. `Infinity`: the end */
  at(t: number): State;
  hasEnded(t: number): boolean;
  /** It only leads the eye from one steady state to the other: nature needs another time for it, or none. */
  isGlide: boolean;
  /** The current over time tells something about it. */
  tellsCurrent: boolean;
  /** These four may cost the whole process: ask only for what is shown. */
  readonly duration: number;
  /** Until the stored charge is used up, s */
  readonly storage?: number;
  /** Until the reverse current is nearly gone, too, s */
  readonly recovery?: number;
  /** Current density over time, A/cm²; not where none flows */
  readonly current?: Line;
  /** The process itself, where something is changed that is only shown */
  readonly under?: Change;
}

export const atRest = (state: State): Change => ({
  end: state,
  tau: state.tau,
  duration: 0,
  tellsCurrent: false,
  isGlide: true,
  at: () => state,
  hasEnded: () => true,
});

/** What the tempo goes by, s: the main time, a longer one if stored charge has to flow off first */
export const pace = ({ tau, duration }: Change) =>
  Math.max(tau, duration / LASTS);

/** Other values of these make another device, which cannot glide. */
const MAKING: Readonly<Record<Simulation, readonly string[]>> = {
  crystal: ["material", "ND", "NA", "length"],
  junction: ["material", "metal", "NA", "ND", "Wp", "Wn"],
  bipolar: ["type", "NE", "NB", "NC", "WE", "WC"],
  mosfet: ["type", "NA", "NK", "dox", "L"],
};

/** Nobody changes these within a lifetime. */
const NEVER_SO_FAST: readonly string[] = ["T", "tau0", "WB"];

const isPairing = (state: State) => "light" in state && isLit(state);

/** The steady state of the moment, or what the device knows better */
function processOf<S extends Simulation>(
  simulation: S,
  shown: StateOf[S],
  end: StateOf[S],
  tau: number,
  isSteady: boolean,
): Process<S> {
  if (tau === 0) return { duration: 0, at: () => end };
  const from = shown.settings as SettingsOf[S];
  const to = end.settings as SettingsOf[S];
  const glide = glideOf<S>(from, to, tau, isSteady);
  const { begin } = DEVICES[simulation];
  return (
    begin?.(shown, glide) ?? {
      duration: LASTS * tau,
      at: (t) => solved(simulation, glide.at(t), end.constants),
    }
  );
}

function begin(
  shown: State,
  end: State,
  tau: number,
  { tellsCurrent, isGlide }: Pick<Change, "tellsCurrent" | "isGlide">,
): Change {
  // Of several values of a dragged slider within one frame only the last one is computed.
  let begun: Process<Simulation> | undefined;
  const process = () =>
    (begun ??= processOf(end.simulation, shown, end, tau, isGlide));
  // Steps there and back leave a rounding.
  const isBeyond = (t: number, end: number) => t >= end * (1 - 1e-9);
  const hasEnded = (t: number) =>
    t === Infinity ||
    (t > 0 && isBeyond(t, LASTS * tau) && isBeyond(t, process().duration));
  let last: { t: number; state: State } | undefined;
  return {
    end,
    tau,
    tellsCurrent,
    isGlide,
    hasEnded,
    at(t) {
      if (t <= 0) return shown;
      if (hasEnded(t)) return end;
      if (last?.t !== t) last = { t, state: process().at(t) };
      return last.state;
    },
    get duration() {
      return process().duration;
    },
    get storage() {
      return process().storage;
    },
    get recovery() {
      return process().recovery;
    },
    get current() {
      return process().current;
    },
  };
}

/** The cut, or light that creates no pairs: it changes no process, it is only shown at once. */
function shownWith(shown: Change, end: State): Change {
  // However often it is moved, a frame looks through one of them.
  const change = shown.under ?? shown;
  const { tau, tellsCurrent, isGlide, hasEnded } = change;
  const over = (state: State): State => {
    if (state === change.end) return end;
    if (state.simulation === "mosfet") {
      const { cut } = end.settings as SettingsOf["mosfet"];
      return solved("mosfet", { ...state.settings, cut }, state.constants);
    }
    if (!("light" in state && "light" in end) || isPairing(state)) return state;
    const { light, hnu, lamp } = end.settings;
    const settings = { ...state.settings, light, hnu, lamp };
    return { ...state, settings, light: end.light } as State;
  };
  let last: { from: State; state: State } | undefined;
  return {
    under: change,
    end,
    tau,
    tellsCurrent,
    isGlide,
    hasEnded,
    at(t) {
      const from = change.at(t);
      if (last?.from !== from) last = { from, state: over(from) };
      return last.state;
    },
    get duration() {
      return change.duration;
    },
    get storage() {
      return change.storage;
    },
    get recovery() {
      return change.recovery;
    },
    get current() {
      return change.current;
    },
  };
}

const stores = <S extends Simulation>(state: StateOf[S]) =>
  (DEVICES[state.simulation as S] as Device<S>).stores(state);

/**
 * What new settings begin, at what `before` shows at the time t: with nothing `before` goes on.
 * Without a tempo what only glides takes as long as what nature does.
 */
export function changeOf(
  before: Change,
  t: number,
  settings: Settings,
  constants: Constants,
  tempo?: Tempo,
): { begins: "nothing" | "fade" | "process"; change: Change } {
  const { end } = before;
  const { simulation } = end;
  const [old, now] = [end.settings, settings] as Record<string, unknown>[];
  const changed = Object.keys(now).filter(
    (name) => !isSameValue(old[name], now[name]),
  );
  if (changed.length === 0 && constants === end.constants)
    return { begins: "nothing", change: before };

  const next = solved(
    simulation,
    settings as SettingsOf[Simulation],
    constants,
  );
  const isOther = changed.some((name) => MAKING[simulation].includes(name));
  if (isOther || constants !== end.constants)
    return { begins: "fade", change: atRest(next) };

  const isPaired = isPairing(end) || isPairing(next);
  const isOnlyShown = (name: string) =>
    name === "cut" || (!isPaired && LIGHT.includes(name));
  if (changed.every(isOnlyShown))
    return { begins: "nothing", change: shownWith(before, next) };

  const tellsCurrent =
    (simulation === "junction" && changed.includes("U")) ||
    (isPaired && changed.some((name) => LIGHT.includes(name)));
  const shown = before.at(t);
  // One that replaces another process is no faster, or a tiny change would hurry it.
  const isRunning = !before.hasEnded(t);
  const isGlide =
    (!isRunning || before.isGlide) &&
    (changed.every(
      (name) => isOnlyShown(name) || NEVER_SO_FAST.includes(name),
    ) ||
      (!stores(shown) && !stores(next)));
  const longest = Math.max(shown.tau, next.tau, isRunning ? before.tau : 0);
  const tau = isGlide && tempo ? glideTime(tempo, longest, isRunning) : longest;
  return {
    begins: "process",
    change: begin(shown, next, tau, { tellsCurrent, isGlide }),
  };
}
