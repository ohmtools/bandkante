import { debounce } from "@solid-primitives/scheduled";
import { createSessionStorage } from "@ui-sdk/core";
import {
  createContext,
  createEffect,
  createMemo,
  createSignal,
  useContext,
} from "solid-js";

import { type Constant, constantsWith } from "~/lib/constants";
import { solved } from "~/lib/devices";
import type { Lens } from "~/lib/lenses";
import { type Link, linkOf, readLink } from "~/lib/link";
import { createArea, createPanels } from "~/lib/ohmtools/open-state";
import { currentStep } from "~/lib/ohmtools/steps";
import { INITIAL, type Settings, settingsWith } from "~/lib/parameters";
import { presetOf, PRESETS } from "~/lib/presets";
import type { SettingsOf, Simulation } from "~/lib/settings";
import {
  chartsIn,
  lensesIn,
  type OfEach,
  ofEach,
  type PanelName,
  panelsIn,
  settingsIn,
  simulationIn,
} from "~/lib/storage";

import { createAddress } from "./address";
import { changedOfDevice, createConstants } from "./constants";
import { createGuide } from "./guide";
import { createSettings } from "./settings";
import { createShadows } from "./shadows";
import { createStatus } from "./status";
import { createStored, fromDevice } from "./stored";
import { createTime } from "./time";

export type SettingsSection = "general" | "constants" | "about";

const ofTab = createSessionStorage("bandkante:params");

/** The other simulations go on only with a link: a start without one begins anew. */
function settingsAtStart(link: Link | null): OfEach<Settings> {
  if (!link) return INITIAL;
  const constants = constantsWith(link.changed ?? changedOfDevice());
  return {
    ...settingsIn(ofTab.get(), constants),
    [link.simulation]: link.settings,
  };
}

/** What the parts of the app share: one of it, made by `App` */
export function createApp() {
  const link = readLink(location.hash);

  const shown = createStored("bandkante:sim", simulationIn, {
    start: link?.simulation,
  });
  const simulation = shown.value;
  const constants = createConstants(link?.changed ?? null);
  const parameters = createSettings({
    simulation,
    constants: constants.all,
    start: settingsAtStart(link),
  });
  const { settings } = parameters;
  const time = createTime({
    simulation,
    settings,
    constants: constants.all,
    isPreparing: parameters.isPreparing,
  });

  const lenses = createStored("bandkante:lens", lensesIn, {
    start: link?.lens
      ? {
          ...fromDevice("bandkante:lens", lensesIn),
          [link.simulation]: link.lens,
        }
      : undefined,
  });
  const lens = createMemo(() => lenses.value()[simulation()]);
  const setLens = (lens: Lens) =>
    lenses.store({ ...lenses.value(), [simulation()]: lens });

  const charts = createStored("bandkante:chart", chartsIn);
  const chart = createMemo(() => charts.value()[simulation()]);
  const setChart = (chart: string) =>
    charts.store({ ...charts.value(), [simulation()]: chart });

  const [readHeads, setReadHeads] = createSignal<OfEach<number | null>>(
    ofEach(() => null),
  );

  const panels = createPanels<PanelName>({
    open:
      fromDevice("bandkante:panels", panelsIn) ??
      (currentStep() === "wide" ? ["measure"] : []),
    atMost: 2,
  });
  const panelsOfDevice = createStored("bandkante:panels", panelsIn);
  createEffect(panels.open, (open) => panelsOfDevice.store([...open]), {
    defer: true,
  });

  const area = createArea<SettingsSection>();
  const [asked, setAsked] = createSignal<{ constant: Constant } | null>(null);

  /** By hand, all at once */
  const load = (
    settings: Settings,
    { lens, chart }: { lens?: Lens; chart?: string } = {},
  ) => {
    parameters.change(settings);
    if (lens) setLens(lens);
    if (chart) setChart(chart);
  };

  const address = createMemo(() =>
    linkOf(simulation(), settings(), lens(), constants.changed()),
  );
  const remember = debounce(
    () => void ofTab.set(JSON.stringify(parameters.ofAll())),
    250,
  );
  createEffect(address, () => remember());
  createAddress({
    link: address,
    onLink: (link) => {
      if (!link) return;
      const { simulation, settings, lens, changed } = link;
      constants.open(changed);
      parameters.open(simulation, settings);
      shown.set(simulation);
      if (lens) lenses.set({ ...lenses.value(), [simulation]: lens });
    },
  });

  return {
    simulation,
    setSimulation: (simulation: Simulation) => {
      parameters.finish();
      shown.store(simulation);
    },
    /** As the controls show them: what the limits allow of what was wished */
    settings,
    change: parameters.change,
    load,
    constants,
    moment: time.moment,
    numbers: time.numbers,
    /** The device that the present settings lead to: hints, formulas */
    steady: createMemo(() =>
      solved(
        simulation(),
        settings() as SettingsOf[Simulation],
        constants.all(),
      ),
    ),
    particles: time.particles,
    current: time.current,
    effect: time.effect,
    thought: time.thought,
    clock: time.clock,
    tempo: time.tempo,
    lens,
    setLens,
    chart,
    setChart,
    /** Place on the device from 0 to 1, `null` where there is none */
    readHead: createMemo(() => readHeads()[simulation()]),
    setReadHead: (u: number | null) =>
      void setReadHeads((all) => ({ ...all, [simulation()]: u })),
    shadows: createShadows({ simulation, settings: parameters, constants }),
    presets: {
      /** Its key, if one is set */
      present: createMemo(() => presetOf(simulation(), settings())),
      apply: (key: string) =>
        load(settingsWith(simulation(), PRESETS[simulation()][key].set)),
    },
    /** Constants, lens, chart and shadows stay. */
    reset: () => load(INITIAL[simulation()]),
    panels,
    guide: createGuide({
      simulation,
      settings: parameters,
      panels,
      setLens,
      setChart,
      think: time.think,
    }),
    status: createStatus({ simulation, settings, constants }),
    /** The dialog; `constant` is the one to lead to, a new object each time */
    dialog: {
      ...area,
      constant: asked,
      showConstant: (constant: Constant) => {
        setAsked({ constant });
        area.show("constants");
      },
    },
    /** What is shown now, as "#sim=…"; the address follows a moment later. */
    link: address,
  };
}

export type AppState = ReturnType<typeof createApp>;

export const AppContext = createContext<AppState>();

export const useApp = () => useContext(AppContext);
