import type { Axis, Chart } from "~/lib/chart";
import { evenly, voltageAxis } from "~/lib/curves";
import type { Device } from "~/lib/device";
import { trimmed, withUnit } from "~/lib/numbers";
import { scaleOf } from "~/lib/scales";
import { say } from "~/lib/texts";

import { breakdownVoltage } from "./marks";
import { atVoltage, borderBetween } from "./solve";
import type { JunctionState } from "./state";

type Charts = Device<"junction">["charts"];
type Options = Parameters<Charts[string]>[1];

const inOrder = (voltages: number[]) =>
  [...new Set(voltages)].sort((a, b) => a - b);

const scaleOfVoltage = ({ settings, constants }: JunctionState) =>
  scaleOf("junction", "U", settings, constants);

/** The states at these voltages; where the slider stops between two of them, that voltage, too */
function along(state: JunctionState, voltages: number[]) {
  const points = voltages.map((U) => ({ U, state: atVoltage(state, U) }));
  const complete = points.flatMap((point, i) => {
    const next = points[i + 1];
    if (!next || !point.state === !next.state) return [point];
    const [beyond, within] = point.state ? [next, point] : [point, next];
    const U = borderBetween(
      beyond.U,
      within.U,
      (U) => atVoltage(state, U) !== undefined,
    );
    return [point, { U, state: atVoltage(state, U) }];
  });
  return {
    x: complete.map(({ U }) => U),
    of: (value: (state: JunctionState) => number) =>
      complete.map(({ state }) => (state ? value(state) : NaN)),
  };
}

/** Places as on the slider of the voltage */
function axisOfSlider(state: JunctionState, options: Options): Axis {
  const { min, max, shareOf } = scaleOfVoltage(state);
  const half = Number((max / 2).toFixed(1));
  return {
    ...voltageAxis(state.settings, options.language, "U"),
    from: min,
    to: max,
    scale: shareOf,
    ticks: [min, -4, -1, 0, half, max].map((at) => ({
      at,
      text: trimmed(at, 2),
    })),
  };
}

function iv(state: JunctionState, options: Options): Chart {
  const { settings, constants, values } = state;
  const { U } = settings;
  const { min, valueAt } = scaleOfVoltage(state);
  const breakdown = breakdownVoltage(state);
  const bend =
    breakdown === undefined
      ? []
      : [0.999, 1, 1.001, 1.01]
          .map((times) => times * breakdown)
          .filter((U) => U > min);
  const shown = options.log ? Math.abs : (j: number) => j;
  const { x, of } = along(
    state,
    inOrder([...evenly(0, 1, 121).map(valueAt), U, ...bend]),
  );

  const j = values.j;
  let note: string | undefined;
  if (breakdown !== undefined && U < 0.9 * breakdown)
    note = `${say(options.language, "marks.breakdown")}: ${withUnit(-breakdown, "UBR")}`;
  else if (Math.abs(U) > constants.thEq && j !== 0)
    note = say(options.language, "comparedTo", {
      value: `r′_d = ${withUnit(values.rd, "rd")}`,
      ratio: withUnit(Math.abs(U / j), "rd"),
    });
  return {
    x: axisOfSlider(state, options),
    y: {
      title: `${say(options.language, "axis.currentDensity")} ${options.log ? "|j|" : "j"} in A/cm²`,
      log: options.log,
    },
    curves: [
      {
        x,
        y: of(({ values }) => shown(values.j)),
        colour: "foreground",
        width: 2,
      },
    ],
    point: { x: U, y: shown(j) },
    guides: [],
    values: `U = ${withUnit(U, "U")}, j = ${withUnit(j, "j")}`,
    ...(note && { note }),
  };
}

const LEAST_CAPACITANCE = 1e-15;

function caps(state: JunctionState, options: Options): Chart {
  const { settings, values } = state;
  const { valueAt } = scaleOfVoltage(state);
  const { x, of } = along(
    state,
    inOrder([...evenly(0, 1, 81).map(valueAt), settings.U]),
  );
  return {
    x: axisOfSlider(state, options),
    y: {
      title: `${say(options.language, "axis.capacitance")} C′ in F/cm²`,
      log: true,
      from: LEAST_CAPACITANCE,
    },
    curves: [
      {
        name: "C′_s",
        x,
        y: of(({ values }) => values.Cs),
        colour: "kind-tu-border",
        width: 2,
      },
      {
        name: "C′_D",
        x,
        y: of(({ values }) => values.CD),
        colour: "kind-s-border",
        width: 2,
      },
    ],
    point: { x: settings.U, y: values.Cs },
    guides: [],
    values: `C′_s = ${withUnit(values.Cs, "Cs")}, C′_D = ${withUnit(values.CD, "CD")}`,
  };
}

const inverseSquare = ({ values }: JunctionState) => values.Cs ** -2;

function invC2(state: JunctionState, options: Options): Chart {
  const { U } = state.settings;
  // The curve reaches the axis as a cold junction, however hot the reverse current makes this one.
  const { UD } = (atVoltage(state, 0) ?? state).values;
  const end = 0.95 * UD;
  const { min } = scaleOfVoltage(state);
  const straight = [...evenly(min, end, 61), ...(U < end ? [U] : [])];
  // U_D lies across the zone, the rest of a higher voltage across the bulk.
  const beyond = U > end ? evenly(end, U, 13) : [];
  const { x, of } = along(state, inOrder([...straight, ...beyond]));
  const y = of(inverseSquare);
  // The curve may end earlier, where the current gets too large.
  const last = x.findLastIndex((U, i) => U <= end && Number.isFinite(y[i]));
  const text = `U_D = ${withUnit(UD, "UD")}`;
  return {
    x: voltageAxis(state.settings, options.language, "U"),
    y: {
      title: `${say(options.language, "axis.inverseCapacitance")} 1/C′_s² in cm⁴/F²`,
    },
    curves: [
      { x, y, colour: "kind-tu-border", width: 2 },
      {
        x: [x[last], UD],
        y: [y[last], 0],
        colour: "ring",
        width: 1.5,
        dashed: true,
      },
    ],
    point: { x: U, y: inverseSquare(state) },
    guides: [{ axis: "x", at: UD, text }],
    values: text,
  };
}

/** By how much the conductance rises and the capacitance falls at the frequency f */
export const changeAt = (f: number, tau: number) =>
  Math.sqrt((Math.hypot(1, 2 * Math.PI * f * tau) + 1) / 2);

/** Cases of a pn junction whose current is not one of minorities that diffuse */
const WITHOUT_DIFFUSION = ["tunnel", "zener", "avalanche"];

function freq(state: JunctionState, { language }: Options): Chart {
  const { values, tauD, settings } = state;
  const isByDiffusion =
    !settings.metal && !WITHOUT_DIFFUSION.includes(state.case);
  const x = evenly(1, 10, 91).map((power) => 10 ** power);
  const change = x.map((f) => changeAt(f, tauD));
  const corner = 1 / (2 * Math.PI * tauD);
  return {
    x: { title: `${say(language, "axis.frequency")} f in Hz`, log: true },
    y: { title: say(language, "axis.relativeToDc"), log: true },
    curves: [
      {
        name: "g′_d",
        x,
        y: isByDiffusion ? change : x.map(() => 1),
        colour: "foreground",
        width: 2,
      },
      {
        name: "C′_D",
        x,
        y: change.map((times) => 1 / times),
        colour: "kind-s-border",
        width: 2,
      },
    ],
    point: null,
    guides: [
      {
        axis: "x",
        at: corner,
        text: `1/(2πτ) = ${withUnit(corner, "fT")}`,
        isLow: true,
      },
    ],
    values: `g′_d = ${withUnit(values.gd, "gd")}, C′_D = ${withUnit(values.CD, "CD")}, τ = ${withUnit(tauD, "tau")}`,
  };
}

export const charts: Charts = { iv, caps, invC2, freq };
