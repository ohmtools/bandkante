import type { Axis, Chart, Curve } from "~/lib/chart";
import type { Device } from "~/lib/device";
import { turned } from "~/lib/mirror";
import { trimmed, withUnit, written } from "~/lib/numbers";
import type { Quantity } from "~/lib/quantities";
import { scaleOf } from "~/lib/scales";
import type { SettingsOf } from "~/lib/settings";
import { say } from "~/lib/texts";

import { limits } from "./effects";
import { solve } from "./solve";
import type { BipolarState } from "./state";

type Charts = Device<"bipolar">["charts"];
type Options = Parameters<Charts[string]>[1];
type Voltages = Pick<SettingsOf["bipolar"], "UBE" | "UCE">;

/** The state at other voltages, or none where the controls would not go */
function at(state: BipolarState, changed: Partial<Voltages>) {
  const { settings, constants } = state;
  const other = solve({ ...settings, ...changed }, constants);
  return limits(other).length ? undefined : other;
}

const evenly = (from: number, to: number, count: number) =>
  Array.from(
    { length: count },
    (_, i) => from + ((to - from) * i) / (count - 1),
  );

/** Rising, and among them exactly the voltage of the operating point */
const withOwn = (own: number, voltages: number[]) =>
  [...voltages.filter((U) => Math.abs(U - own) > 1e-6), own].sort(
    (a, b) => a - b,
  );

/** Below it a logarithmic axis has nothing to say. */
const LEAST_CURRENT = 1e-20;

const drawn = ({ log }: Options, j = NaN) =>
  log ? Math.max(Math.abs(j), LEAST_CURRENT) : j;

/** The axes of a pnp have the values of the npn and are named −U_CE, −j_C. */
const minus = ({ settings }: BipolarState) =>
  settings.type === "pnp" ? "−" : "";

const voltageAxis = (
  state: BipolarState,
  { language }: Options,
  symbol: string,
): Axis => ({
  title: `${say(language, "axis.voltage")} ${minus(state)}${symbol} in V`,
});

const currentAxis = (
  state: BipolarState,
  { language, log }: Options,
  name: "axis.collectorCurrent" | "axis.currentDensity",
  symbol: string,
): Axis => ({
  title: `${say(language, name)} ${log ? `|${symbol}|` : minus(state) + symbol} in A/cm²`,
  log,
});

/** "U_CE = −1,00 V", with the real sign */
const read = (
  { settings }: BipolarState,
  symbol: string,
  quantity: Quantity,
  value: number,
) => `${symbol} = ${withUnit(turned(quantity, value, settings), quantity)}`;

/** An Early voltage up to here leaves the family of curves room beside its line, V */
const DRAWN_EARLY = 60;

function output(state: BipolarState, options: Options): Chart {
  const { UBE, UCE } = state.settings;
  const { jC, jnC, Uea } = state.values;
  const x = withOwn(UCE, [...evenly(-2, 10, 73), ...evenly(-0.34, 0.34, 35)]);
  const family = [-0.06, -0.03, 0, 0.03, 0.06].map((step): Curve => ({
    x,
    y: x.map((UCE) =>
      drawn(options, at(state, { UBE: UBE + step, UCE })?.values.jC),
    ),
    ...(step === 0
      ? { colour: "foreground", width: 2 }
      : { colour: "ring", width: 1 }),
  }));

  const heights = family
    .flatMap(({ y }) => Array.from(y))
    .filter(Number.isFinite);
  const [least, most] = [Math.min(...heights), Math.max(...heights)];
  // The deep negative branch may leave the picture, or it would flatten everything else.
  const ends = !options.log &&
    most > 0 && {
      from: Math.max(Math.min(0, 1.1 * least), -0.5 * most),
      to: 1.1 * most,
    };

  const values = [
    read(state, "U_CE", "UCE", UCE),
    read(state, "j_C", "jC", jC!),
  ];
  const early = Uea === undefined ? undefined : read(state, "U_ea", "Uea", Uea);
  if (early) values.push(early);
  const chart: Chart = {
    x: { ...voltageAxis(state, options, "U_CE"), from: -2, to: 10 },
    y: {
      ...currentAxis(state, options, "axis.collectorCurrent", "j_C"),
      ...ends,
    },
    curves: family,
    point: { x: UCE, y: drawn(options, jC) },
    guides: [],
    values: values.join(", "),
  };
  if (options.log || !early || Uea! >= DRAWN_EARLY) return chart;
  return {
    ...chart,
    x: { ...chart.x, from: Math.min(-2, -Uea!) },
    curves: [
      {
        x: [-Uea!, UCE],
        y: [0, jnC!],
        colour: "ring",
        width: 1,
        dashed: true,
      },
      ...family,
    ],
    guides: [{ axis: "x", at: -Uea!, text: early }],
  };
}

function transfer(state: BipolarState, options: Options): Chart {
  const { settings, constants, values } = state;
  const { UBE } = settings;
  const { min, max, valueAt, shareOf } = scaleOf(
    "bipolar",
    "UBE",
    settings,
    constants,
  );
  const x = withOwn(UBE, evenly(0, 1, 101).map(valueAt));
  const states = x.map((UBE) => at(state, { UBE })?.values);
  const curve = (
    name: string,
    quantity: "jC" | "jB",
    colour: Curve["colour"],
  ): Curve => ({
    name,
    x,
    y: states.map((values) => drawn(options, values?.[quantity])),
    colour,
    width: 2,
  });
  return {
    x: {
      ...voltageAxis(state, options, "U_BE"),
      from: min,
      to: max,
      ticks: [-5, -1, 0, 0.3, 0.6, 0.9].map((at) => ({
        at,
        text: trimmed(at),
      })),
      scale: shareOf,
    },
    y: currentAxis(state, options, "axis.currentDensity", "j"),
    curves: [
      curve("j_C", "jC", "foreground"),
      curve("j_B", "jB", "kind-s-border"),
    ],
    point: { x: UBE, y: drawn(options, values.jC) },
    guides: [],
    values: [
      read(state, "U_BE", "UBE", UBE),
      read(state, "j_C", "jC", values.jC!),
      read(state, "j_B", "jB", values.jB!),
    ].join(", "),
  };
}

/** What stands in place of a gain: in the avalanche I_B turns its sign. */
const withoutGain = (
  { values, jAvalanche }: BipolarState,
  { language }: Options,
) =>
  say(
    language,
    values.jB! < 0 && jAvalanche > -values.jB! ? "noGainAvalanche" : "noGain",
  );

function betaIc(state: BipolarState, options: Options): Chart {
  const { B, jC } = state.values;
  const { UBE } = state.settings;
  const from = B === undefined ? 0.2 : Math.min(0.2, UBE);
  const points = withOwn(UBE, evenly(from, 0.95, 81))
    .map((UBE) => at(state, { UBE })?.values)
    .filter((values) => values?.B !== undefined);
  const note = B === undefined ? withoutGain(state, options) : undefined;
  return {
    x: {
      title: `${say(options.language, "axis.collectorCurrent")} ${minus(state)}j_C in A/cm²`,
      log: true,
      ...(!points.length && { from: 1e-6, to: 1e4 }),
    },
    y: { title: `${say(options.language, "axis.gain")} B`, from: 0 },
    curves: [
      {
        x: points.map((values) => values!.jC!),
        y: points.map((values) => values!.B!),
        colour: "foreground",
        width: 2,
      },
    ],
    point: B === undefined ? null : { x: jC!, y: B },
    guides: [],
    values: note ?? `B = ${written(B!)}`,
    ...(note && { note }),
  };
}

function betaF(state: BipolarState, options: Options): Chart {
  const { fbeta, fT } = state.values;
  const axes = {
    x: {
      title: `${say(options.language, "axis.frequency")} f in Hz`,
      log: true,
      from: 1e3,
      to: 1e12,
    },
    y: {
      title: `${say(options.language, "axis.smallSignalGain")} |β|`,
      log: true,
    },
    point: null,
  };
  if (fbeta === undefined) {
    const note = withoutGain(state, options);
    return {
      ...axes,
      y: { ...axes.y, from: 1, to: 1e3 },
      curves: [],
      guides: [],
      values: note,
      note,
    };
  }
  const { beta0 } = state;
  const f = evenly(3, 12, 81).map((power) => 10 ** power);
  const marked = [{ at: fbeta, text: read(state, "f_β", "fbeta", fbeta) }];
  if (fT !== undefined)
    marked.push({ at: fT, text: read(state, "f_T", "fT", fT) });
  return {
    ...axes,
    curves: [
      {
        x: f,
        y: f.map((f) => beta0 / Math.hypot(1, f / fbeta)),
        colour: "foreground",
        width: 2,
      },
    ],
    guides: marked.map((mark) => ({ axis: "x", isLow: true, ...mark })),
    values: [`β₀ = ${written(beta0)}`, ...marked.map(({ text }) => text)].join(
      ", ",
    ),
  };
}

export const charts: Charts = { output, transfer, betaIc, betaF };
