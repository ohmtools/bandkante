import type { Axis, Chart, Curve } from "~/lib/chart";
import { evenly, minus, read, voltageAxis, withOwn } from "~/lib/curves";
import type { Device } from "~/lib/device";
import { trimmed, withUnit, written } from "~/lib/numbers";
import { say } from "~/lib/texts";

import { relativeCapacitance } from "./capacitance";
import { limits } from "./limits";
import { pinchOff } from "./marks";
import { solve } from "./solve";
import type { MosfetState } from "./state";
import { transistorOf, type Voltages } from "./transistor";

type Charts = Device<"mosfet">["charts"];
type Options = Parameters<Charts[string]>[1];

/** Rounded, so that spans share their voltages */
const span = (from: number, to: number, count: number) =>
  evenly(from, to, count).map((U) => Number(U.toFixed(6)));

/** The state at other voltages, or none where the controls would not go */
function at(state: MosfetState, changed: Partial<Voltages>) {
  const { settings, constants } = state;
  const other = solve({ ...settings, ...changed }, constants);
  return limits(other).length ? undefined : other;
}

const currentAxis = (
  { settings }: MosfetState,
  { language, log }: Options,
): Axis => {
  const symbol = log ? "|I_D|" : `${minus(settings)}I_D`;
  return {
    title: `${say(language, "axis.drainCurrent")} ${symbol} in A/µm`,
    log,
  };
};

const capacitanceAxis = ({ language }: Options, symbol: string): Axis => ({
  title: `${say(language, "axis.capacitanceRel")} ${symbol}`,
  from: 0,
  to: 1.1,
});

function output(state: MosfetState, options: Options): Chart {
  const { settings, constants, values } = state;
  const { UGS, UDS, UBS } = settings;
  const shown = options.log ? Math.abs : (current: number) => current;
  const current = (changed: Partial<Voltages>) =>
    shown(at(state, changed)?.values.ID ?? NaN);

  const x = withOwn(UDS, [...span(-1, 5, 61), ...span(-0.34, 0.34, 35)]);
  const family = [-0.4, -0.2, 0, 0.2, 0.4].map((step): Curve => {
    const isOwn = step === 0;
    return {
      x,
      y: x.map((UDS) => current({ UGS: UGS + step, UDS })),
      colour: isOwn ? "foreground" : "ring",
      width: isOwn ? 2 : 1,
    };
  });

  const fet = transistorOf(settings, constants);
  const pinchedOff = Array.from({ length: 41 }, (_, i) => {
    const gate = UGS + (i - 20) / 50;
    return { UGS: gate, UDS: pinchOff(fet, { UGS: gate, UBS }) };
  }).filter((point): point is typeof point & { UDS: number } =>
    Number.isFinite(point.UDS),
  );

  const heights = family.flatMap(({ y }) =>
    Array.from(y).filter((height, i) => x[i] !== 0 && height === height),
  );
  const [least, most] = [Math.min(...heights), Math.max(...heights)];
  const ends = options.log
    ? { from: least }
    : { from: Math.max(Math.min(0, 1.1 * least), -1.5 * most), to: 1.1 * most };
  return {
    x: { ...voltageAxis(settings, options.language, "U_DS"), from: -1, to: 5 },
    y: { ...currentAxis(state, options), ...(most > 0 && ends) },
    curves: [
      ...family,
      {
        name: "U_DSsat",
        x: pinchedOff.map(({ UDS }) => UDS),
        y: pinchedOff.map(current),
        colour: "kind-s-border",
        width: 1.5,
        dashed: true,
      },
    ],
    point: { x: UDS, y: shown(values.ID) },
    guides: [],
    values: `${read(settings, "U_DS", "UDS", UDS)}, ${read(settings, "I_D", "ID", values.ID)}`,
  };
}

/** Without a voltage from source to drain nothing flows at any gate voltage: such an axis needs ends of its own, A/µm. */
const NO_CURRENT = { from: 1e-12, to: 1e-3 };

function transfer(state: MosfetState, options: Options): Chart {
  const { settings, values } = state;
  const { Uth, UT, Ich, ID, gm } = values;
  const shown = options.log ? Math.abs : (current: number) => current;
  const x = withOwn(settings.UGS, span(-3, 3, 91));
  const states = x.map((UGS) => at(state, { UGS })?.values);
  const { from, to } = NO_CURRENT;
  const ends = states.some((values) => values?.ID)
    ? {}
    : { from: options.log ? from : 0, to };
  const curves: Curve[] = [
    {
      name: "I_D",
      x,
      y: states.map((values) => shown(values?.ID ?? NaN)),
      colour: "foreground",
      width: 2,
    },
    {
      name: "g_m · 0,5 V",
      x,
      y: states.map((values) => 0.5 * (values?.gm ?? NaN)),
      colour: "kind-s-border",
      width: 1.5,
      dashed: true,
    },
  ];
  return {
    x: {
      ...voltageAxis(settings, options.language, "U_GS"),
      from: -3,
      to: 3,
      ticks: [-3, -1, 0, 1, 3].map((at) => ({ at, text: trimmed(at) })),
    },
    y: { ...currentAxis(state, options), ...ends },
    curves: options.log ? curves.slice(0, 1) : curves,
    point: { x: settings.UGS, y: shown(ID) },
    guides: [],
    values: `${read(settings, "U_th", "Uth", Uth)}, ${say(options.language, "perDecade", { swing: written(state.swing * 1000) })}, g_m = ${withUnit(gm, "gm")}`,
    note: say(options.language, "vsBipolar", {
      gmMosfet: withUnit(gm, "gm"),
      gmBipolar: withUnit(Math.abs(Ich) / UT, "gm"),
    }),
  };
}

function cv(state: MosfetState, options: Options): Chart {
  const { settings, constants, values } = state;
  const fet = transistorOf(settings, constants);
  const UGB = settings.UGS - settings.UBS;
  const x = withOwn(UGB, span(-3.5, 6, 320));
  return {
    x: {
      ...voltageAxis(settings, options.language, "U_GB"),
      from: -3.5,
      to: 6,
    },
    y: capacitanceAxis(options, "C′/C′_ox"),
    curves: [
      {
        x,
        y: x.map((UGB) => relativeCapacitance(fet, UGB)),
        colour: "foreground",
        width: 2,
      },
    ],
    point: { x: UGB, y: relativeCapacitance(fet, UGB) },
    guides: [],
    values: `C′_ox = ${withUnit(values.Cox, "Cox")}`,
  };
}

function gateCaps(state: MosfetState, options: Options): Chart {
  const { settings } = state;
  const { UDS } = settings;
  const whole = state.values.CoxTotal;
  const { CGS, CGD, CDB } = state.capacitances;
  const x = withOwn(UDS, span(-1, 5, 73));
  const all = x.map((UDS) => at(state, { UDS })?.capacitances);
  const curve = (
    name: string,
    key: "CGS" | "CGD" | "CGB",
    colour: Curve["colour"],
  ): Curve => ({
    name,
    x,
    y: all.map((one) => (one ? one[key] / whole : NaN)),
    colour,
    width: 2,
  });
  const curves = [
    curve("C_GS", "CGS", "kind-ue-border"),
    curve("C_GD", "CGD", "kind-pr-border"),
    curve("C_GB", "CGB", "ring"),
  ];
  // The overlaps of a short channel add to C_ox.
  const heights = curves.flatMap(({ y }) => Array.from(y).filter(isFinite));
  const axis = capacitanceAxis(options, "C/C_ox");
  const farads = (value: number) => withUnit(value, "CoxTotal");
  return {
    x: { ...voltageAxis(settings, options.language, "U_DS"), from: -1, to: 5 },
    y: { ...axis, to: Math.max(axis.to!, ...heights.map((y) => 1.05 * y)) },
    curves,
    point: { x: UDS, y: CGS / whole },
    guides: [],
    values: `C_GS = ${farads(CGS)}, C_GD = ${farads(CGD)}`,
    note: `C_iss = ${farads(CGS + CGD)}, C_rss = ${farads(CGD)}, C_oss = ${farads(CDB + CGD)}`,
  };
}

export const charts: Charts = { output, transfer, cv, gateCaps };
