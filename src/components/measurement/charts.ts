import type { Chart, Line } from "~/lib/chart";
import type { Device, State } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import type { Language } from "~/lib/language";
import { mix } from "~/lib/mix";
import type { Simulation } from "~/lib/settings";
import { say, type TextKey } from "~/lib/texts";

/** In the order of the menu, the first is the default. */
export const chartsOf = (simulation: Simulation): readonly string[] =>
  Object.keys(DEVICES[simulation].charts);

export const nameOf = (chart: string) => `charts.${chart}` as TextKey;

/** Charts that leave the scale to the user, and whether they begin with powers of ten */
const LOG_AT_FIRST: Readonly<Record<string, boolean>> = {
  iv: true,
  output: false,
  transfer: true,
};
export const hasChoice = (chart: string) => chart in LOG_AT_FIRST;
export const isLogAtFirst = (chart: string) => LOG_AT_FIRST[chart] ?? false;

/** `undefined` if this device has no such chart */
export const chartOf = (
  state: State,
  { chart, ...options }: { chart: string; language: Language; log: boolean },
): Chart | undefined =>
  (DEVICES[state.simulation] as Device<Simulation>).charts[chart]?.(
    state,
    options,
  );

const MARGIN = 1.05;
/** The current before the change must not flatten all that follows: at most so many times the largest reverse one */
const MOST = 3;
/** So many times as long as the recovery takes the chart goes on. */
const AFTERWARDS = 3;

/**
 * The current of a process as far as it has come, on axes for all of it. `now`: the current at this very
 * moment, or in strong slow motion the curve would grow in leaps from one computed moment to the next
 */
export function currentOverTime(
  { x, y }: Line,
  {
    until,
    now,
    duration,
    storage,
    recovery,
  }: {
    until: number;
    now?: number;
    duration: number;
    storage?: number;
    recovery?: number;
  },
  language: Language,
): Chart {
  const MICRO = 1e6;
  const [times, currents] = [Array.from(x), Array.from(y)];
  const least = Math.min(0, ...currents);
  const most = Math.max(0, ...currents);
  // What follows is long and shows nothing more.
  const end = recovery ? Math.min(duration, AFTERWARDS * recovery) : duration;
  const isSeen = (_: number, i: number) => times[i] <= Math.min(until, end);
  const [seenTimes, seen] = [times.filter(isSeen), currents.filter(isSeen)];
  if (now !== undefined && until > 0 && until <= end) {
    seenTimes.push(until);
    seen.push(now);
  }
  // The axis ends between two computed moments.
  const next = times.findIndex((t) => t > end);
  if (until > end && next > 0) {
    const share = (end - times[next - 1]) / (times[next] - times[next - 1]);
    seenTimes.push(end);
    seen.push(mix(currents[next - 1], currents[next], share));
  }
  return {
    x: {
      title: `${say(language, "axis.time")} t in µs`,
      from: 0,
      to: end * MICRO,
    },
    y: {
      title: `${say(language, "axis.currentDensity")} j in A/cm²`,
      from: MARGIN * least,
      to: MARGIN * (storage ? Math.min(most, -MOST * least) : most),
    },
    curves: [
      {
        x: seenTimes.map((t) => t * MICRO),
        y: seen,
        colour: "foreground",
      },
    ],
    point: null,
    guides: (
      [
        [storage, "t_s"],
        [recovery, "t_rr"],
      ] as const
    ).flatMap(([at, text]) =>
      at ? [{ axis: "x" as const, at: at * MICRO, text }] : [],
    ),
    values: "",
  };
}
