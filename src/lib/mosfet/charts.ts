import type { Axis, Chart, Curve } from "~/lib/chart";
import type { Device } from "~/lib/device";
import { trimmed, withUnit, written } from "~/lib/numbers";
import type { Quantity } from "~/lib/quantities";
import { say } from "~/lib/texts";

import { relativeCapacitance } from "./capacitance";
import { limits } from "./limits";
import { pinchOff } from "./marks";
import { solve } from "./solve";
import type { MosfetState } from "./state";
import { transistorOf, type Voltages } from "./transistor";

type Charts = Device<"mosfet">["charts"];
type Options = Parameters<Charts[string]>[1];

/** Axes and curves of a pFET are those of the nFET and named −U_DS, −I_D; its texts have the real signs. */
const isPfet = ({ settings }: MosfetState) => settings.type === "pfet";
const minus = (state: MosfetState) => (isPfet(state) ? "−" : "");
const real = (state: MosfetState, value: number, quantity: Quantity) =>
  withUnit(isPfet(state) ? -value : value, quantity);

/** Even voltages, each span as [from, to, count], and among them exactly `own` */
function voltages(own: number, ...spans: [number, number, number][]) {
  const even = spans.flatMap(([from, to, count]) =>
    Array.from({ length: count }, (_, i) =>
      Number((from + ((to - from) * i) / (count - 1)).toFixed(6)),
    ),
  );
  const others = even.filter((voltage) => Math.abs(voltage - own) > 1e-6);
  return [...new Set([...others, own])].sort((a, b) => a - b);
}

/** The state at other voltages, or none where the controls would not go */
function at(state: MosfetState, changed: Partial<Voltages>) {
  const { settings, constants } = state;
  const other = solve({ ...settings, ...changed }, constants);
  return limits(other).length ? undefined : other;
}

const voltageAxis = (
  state: MosfetState,
  { language }: Options,
  symbol: string,
): Axis => ({
  title: `${say(language, "axis.voltage")} ${minus(state)}${symbol} in V`,
});

const currentAxis = (state: MosfetState, { language, log }: Options): Axis => {
  const symbol = log ? "|I_D|" : `${minus(state)}I_D`;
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

  const x = voltages(UDS, [-1, 5, 61], [-0.34, 0.34, 35]);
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
    x: { ...voltageAxis(state, options, "U_DS"), from: -1, to: 5 },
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
    values: `U_DS = ${real(state, UDS, "UDS")}, I_D = ${real(state, values.ID, "ID")}`,
  };
}

/** Without a voltage from source to drain nothing flows at any gate voltage: such an axis needs ends of its own, A/µm. */
const NO_CURRENT = { from: 1e-12, to: 1e-3 };

function transfer(state: MosfetState, options: Options): Chart {
  const { settings, values } = state;
  const { Uth, UT, Ich, ID, gm } = values;
  const shown = options.log ? Math.abs : (current: number) => current;
  const x = voltages(settings.UGS, [-3, 3, 91]);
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
      ...voltageAxis(state, options, "U_GS"),
      from: -3,
      to: 3,
      ticks: [-3, -1, 0, 1, 3].map((at) => ({ at, text: trimmed(at) })),
    },
    y: { ...currentAxis(state, options), ...ends },
    curves: options.log ? curves.slice(0, 1) : curves,
    point: { x: settings.UGS, y: shown(ID) },
    guides: [],
    values: `U_th = ${real(state, Uth, "Uth")}, S = ${written(state.swing * 1000)} mV/dec, g_m = ${withUnit(gm, "gm")}`,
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
  const x = voltages(UGB, [-3.5, 6, 320]);
  return {
    x: { ...voltageAxis(state, options, "U_GB"), from: -3.5, to: 6 },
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
  const { UDS } = state.settings;
  const whole = state.values.CoxTotal;
  const { CGS, CGD, CDB } = state.capacitances;
  const x = voltages(UDS, [-1, 5, 73]);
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
  const farads = (value: number) => withUnit(value, "CoxTotal");
  return {
    x: { ...voltageAxis(state, options, "U_DS"), from: -1, to: 5 },
    y: capacitanceAxis(options, "C/C_ox"),
    curves: [
      curve("C_GS", "CGS", "kind-ue-border"),
      curve("C_GD", "CGD", "kind-pr-border"),
      curve("C_GB", "CGB", "ring"),
    ],
    point: { x: UDS, y: CGS / whole },
    guides: [],
    values: `C_GS = ${farads(CGS)}, C_GD = ${farads(CGD)}`,
    note: `C_iss = ${farads(CGS + CGD)}, C_rss = ${farads(CGD)}, C_oss = ${farads(CDB + CGD)}`,
  };
}

export const charts: Charts = { output, transfer, cv, gateCaps };
