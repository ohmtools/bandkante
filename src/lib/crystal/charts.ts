import type { Axis, Curve } from "~/lib/chart";
import type { Constants } from "~/lib/constants";
import type { Device } from "~/lib/device";
import type { Language } from "~/lib/language";
import { isLit } from "~/lib/light";
import { trimmed, withUnit, written } from "~/lib/numbers";
import { materialAt, mobility, velocity } from "~/lib/physics";
import type { Material } from "~/lib/settings";
import { say } from "~/lib/texts";

import { type Equilibrium, equilibriumOf } from "./equilibrium";
import { conductivityInTheDark } from "./solve";
import type { CrystalState } from "./state";

const evenly = (from: number, to: number, steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => from + ((to - from) * i) / steps);

/** Twenty places for each power of ten */
const decades = (from: number, to: number) =>
  evenly(from, to, 20 * (to - from)).map((exponent) => 10 ** exponent);

const LOOKS = {
  n: { colour: "kind-ue-border", name: "electrons" },
  p: { colour: "kind-pr-border", name: "holes" },
} as const;

/** The carriers that the doping makes many, and the others */
const majorityFirst = ({ settings: { ND, NA } }: CrystalState) =>
  NA > ND ? (["p", "n"] as const) : (["n", "p"] as const);

const isEmpty = (state: CrystalState) => state.case === "insulator";

/** Without carriers every curve is 0 and none is in view: such an axis needs ends of its own. */
const ends = (state: CrystalState, from: number, to: number) =>
  isEmpty(state) ? { from, to } : {};

const materialOf = ({ settings, constants }: CrystalState) =>
  materialAt(settings.material, settings.T, constants);

const kelvins = (T: number) => `${trimmed(Math.round(T))} K`;

const COLDEST = 1000 / 50;
const HOTTEST = 1000 / 800;

const temperatureAxis = (language: Language): Axis => ({
  title: say(language, "axis.temperatureInv"),
  from: HOTTEST,
  to: COLDEST,
  ticks: [300, 100, 50].map((T) => ({ at: 1000 / T, text: kelvins(T) })),
});

function overTemperature(
  { settings, constants }: CrystalState,
  curves: readonly (Omit<Curve, "x" | "y"> & {
    of: (bar: Equilibrium) => number;
  })[],
): Curve[] {
  const x = evenly(HOTTEST, COLDEST, 300);
  const bars = x.map((place) =>
    equilibriumOf({ ...settings, T: 1000 / place }, constants),
  );
  return curves.map(({ of, ...look }) => ({ ...look, x, y: bars.map(of) }));
}

/** The charts over T show what heat alone does, and say so under light. */
function withoutLight(state: CrystalState, language: Language, values: string) {
  const note = say(language, "withoutLight");
  return isLit(state) ? { values: `${values} (${note})`, note } : { values };
}

type ChartOf = Device<"crystal">["charts"][string];

const densityT: ChartOf = (state, { language }) => {
  const { T } = state.settings;
  const { ni, n, p } = state.values;
  const [carrier] = majorityFirst(state);
  const density = { n, p }[carrier];
  const values = [
    `T = ${kelvins(T)}`,
    `${carrier} = ${withUnit(density, "n")}`,
    `n_i = ${withUnit(ni, "ni")}`,
  ];
  return {
    x: temperatureAxis(language),
    y: {
      title: say(language, "axis.majorities"),
      log: true,
      from: 1e6,
      ...ends(state, 1e6, 1e20),
    },
    curves: overTemperature(state, [
      {
        colour: LOOKS[carrier].colour,
        name: carrier,
        of: (bar) => bar[carrier],
      },
      {
        colour: "ring",
        width: 1.5,
        dashed: true,
        name: "n_i",
        of: (bar) => bar.material.ni,
      },
    ]),
    point: { x: 1000 / T, y: density },
    guides: [],
    ...withoutLight(state, language, values.join(", ")),
  };
};

const sigmaT: ChartOf = (state, { language }) => {
  const { T } = state.settings;
  const { n, p, mun, mup } = state.values;
  const sigma = conductivityInTheDark({
    material: state.constants,
    n,
    p,
    mun,
    mup,
  });
  const curves = overTemperature(state, [
    { colour: "foreground", of: conductivityInTheDark },
  ]);
  return {
    x: temperatureAxis(language),
    y: {
      title: `${say(language, "axis.conductivity")} σ in S/cm`,
      log: true,
      from: Math.max(1e-12, Math.min(...Array.from(curves[0].y))),
      ...ends(state, 1e-12, 1e4),
    },
    curves,
    point: { x: 1000 / T, y: sigma },
    guides: [],
    ...withoutLight(state, language, `σ = ${withUnit(sigma, "sigma")}`),
  };
};

const drift: ChartOf = (state, { language }) => {
  const { mun, mup, E, vn, vp } = state.values;
  const { electrons, holes } = materialOf(state);
  const speed = {
    n: (field: number) => velocity(electrons, mun, field),
    p: (field: number) => velocity(holes, mup, field),
  };
  const [carrier] = majorityFirst(state);
  const x = decades(1, 6);
  const shown = Math.max(Math.abs(E), x[0]);
  const values = [
    `E = ${withUnit(E, "E")}`,
    `v_${carrier} = ${withUnit({ n: vn, p: vp }[carrier], "vn")}`,
  ];
  return {
    x: {
      title: `${say(language, "axis.field")} E in V/cm`,
      log: true,
      from: 10,
      to: 1e6,
    },
    y: {
      title: `${say(language, "axis.driftVelocity")} v_D in cm/s`,
      log: true,
      ...ends(state, 1e3, 1e8),
    },
    curves: (["n", "p"] as const).map((kind) => ({
      colour: LOOKS[kind].colour,
      name: say(language, LOOKS[kind].name),
      x,
      y: x.map(speed[kind]),
    })),
    point: { x: shown, y: isEmpty(state) ? 1e3 : speed[carrier](shown) },
    guides: [],
    values: values.join(", "),
  };
};

const mobilityOverDoping: ChartOf = (state, { language }) => {
  const { ND, NA, T } = state.settings;
  const { electrons, holes } = materialOf(state);
  const of = {
    n: (doping: number) => mobility(electrons, doping),
    p: (doping: number) => mobility(holes, doping),
  };
  const [carrier, other] = majorityFirst(state);
  const N = ND + NA;
  const x = decades(13, 20);
  const shown = Math.max(N, x[0]);
  const values = [
    `N = ${withUnit(N, "ND")}`,
    `μ_${carrier} = ${written(of[carrier](N))}`,
    `μ_${other} = ${withUnit(of[other](N), "mun")}`,
  ];
  return {
    x: {
      title: `${say(language, "axis.doping")} N in cm⁻³`,
      log: true,
      from: 1e13,
      to: 1e20,
    },
    y: {
      title: `${say(language, "axis.mobility")} μ in cm²/(V·s)`,
      log: true,
      ...ends(state, 1, 1e4),
    },
    curves: (["n", "p"] as const).map((kind) => ({
      colour: LOOKS[kind].colour,
      name: `μ_${kind}`,
      x,
      y: x.map(of[kind]),
    })),
    point: { x: shown, y: isEmpty(state) ? 1 : of[carrier](shown) },
    guides: [],
    values: values.join(", "),
    note: say(language, "atT", { temperature: kelvins(T) }),
  };
};

interface Gap {
  /** null: only here to compare with, so it has no constant */
  material: Material | null;
  name: string;
  value: number;
  isInsulator?: boolean;
}

const gapsOf = (constants: Constants): Gap[] => [
  { material: "Si", name: "Si", value: constants.Wg_Si },
  { material: "Ge", name: "Ge", value: constants.Wg_Ge },
  { material: "GaAs", name: "GaAs", value: constants.Wg_GaAs },
  { material: "GaN", name: "GaN", value: constants.Wg_GaN },
  { material: "AlN", name: "AlN", value: constants.Wg_AlN },
  { material: null, name: "Si₃N₄", value: 5.1, isInsulator: true },
  {
    material: "SiO2",
    name: "SiO₂",
    value: constants.Wg_SiO2,
    isInsulator: true,
  },
];

const gaps: ChartOf = ({ settings, constants }, { language }) => {
  const all = gapsOf(constants);
  return {
    x: { title: say(language, "material") },
    y: {
      title: `${say(language, "axis.bandGap")} W_g in eV`,
      from: 0,
      to: Math.max(9, ...all.map(({ value }) => value)),
    },
    curves: [],
    bars: all.map(({ material, name, value, isInsulator }) => ({
      name,
      value,
      colour: isInsulator ? "ring" : "foreground",
      isCurrent: material === settings.material,
    })),
    point: null,
    guides: [{ axis: "y", at: 4, text: say(language, "metalLimit") }],
    values: all
      .map(({ name, value }) => `${name} ${written(value)} eV`)
      .join(", "),
  };
};

/** Without a word an empty chart would look broken. */
const saysIfEmpty =
  (chartOf: ChartOf): ChartOf =>
  (state, options) => ({
    ...chartOf(state, options),
    ...(isEmpty(state) && { note: say(options.language, "noCarriers") }),
  });

export const charts = {
  densityT: saysIfEmpty(densityT),
  sigmaT: saysIfEmpty(sigmaT),
  drift: saysIfEmpty(drift),
  mobility: saysIfEmpty(mobilityOverDoping),
  gaps,
};
