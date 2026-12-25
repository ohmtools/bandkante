import { createEffect, lazy, Loading, Show } from "solid-js";

import Bench from "~/components/bench/bench";
import { Brand } from "~/components/header/brand";
import { HeaderActions } from "~/components/header/header-actions";
import { AppShell } from "~/components/ohmtools/app-shell";
import { Panel } from "~/components/ohmtools/panel";
import { Views } from "~/components/ohmtools/views";
import { Settings } from "~/components/settings/settings";
import { followColorScheme } from "~/lib/ohmtools/color-scheme";
import { createStep } from "~/lib/ohmtools/steps";
import { SIMULATIONS } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { AppContext, createApp } from "~/state/app";
import { catchOffer } from "~/state/installing";
import { language, text } from "~/state/language";
import { keepOffline } from "~/state/updates";

import "./App.css";

const Measurement = lazy(() => import("~/components/measurement/measurement"));
const MapPanel = lazy(() => import("~/components/map/map-panel"));
const Guide = lazy(() => import("~/components/guide/guide"));

const NAMES = {
  crystal: ["simCrystal", "simCrystalShort"],
  junction: ["simJunction", "simJunctionShort"],
  bipolar: ["simBipolar", "simBipolarShort"],
  mosfet: ["simMosfet", "simMosfet"],
} as const;

followColorScheme();
catchOffer();
keepOffline();

export default function App() {
  const app = createApp();
  const { panels } = app;
  const step = createStep();
  createEffect(language, (language) => {
    document.documentElement.lang = language;
  });
  return (
    <AppContext value={app}>
      <AppShell
        locale={language()}
        title="Bandkante"
        brand={<Brand />}
        actions={<HeaderActions />}
      >
        <Views
          label={text("simsLabel")}
          views={SIMULATIONS.map((simulation) => ({
            value: simulation,
            label: () => <SimulationName simulation={simulation} />,
          }))}
          value={app.simulation()}
          onValueChange={(name) => app.setSimulation(name as Simulation)}
        />
        <Bench />
        <Panel
          {...panels.panel("measure")}
          title={text("measurement")}
          storageKey="bandkante:width-measure"
          width={{ min: 280, initial: 330, max: 560 }}
        >
          <Loading>
            <Measurement />
          </Loading>
        </Panel>
        <Panel
          {...panels.panel("map")}
          title={text("map")}
          storageKey="bandkante:width-map"
          width={{ min: 300, initial: 360, max: 560 }}
        >
          <Loading>
            <MapPanel />
          </Loading>
        </Panel>
        {/* Below that it is a card in the bench: what it sets has to stay in sight. */}
        <Show when={step() === "wide"}>
          <Panel
            {...panels.panel("guide")}
            title={text("guide")}
            storageKey="bandkante:width-guide"
            width={{ min: 280, initial: 340, max: 480 }}
          >
            <Loading>
              <Guide />
            </Loading>
          </Panel>
        </Show>
        <Settings />
      </AppShell>
    </AppContext>
  );
}

/** The long one where the header has room for it */
function SimulationName(props: { simulation: Simulation }) {
  return (
    <>
      <span class="truncate roomy:hidden">
        {text(NAMES[props.simulation][1])}
      </span>
      <span class="hidden truncate roomy:inline">
        {text(NAMES[props.simulation][0])}
      </span>
    </>
  );
}
