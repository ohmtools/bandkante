import { createMediaQuery } from "@solid-primitives/media";
import { createEffect, lazy, Loading, Show } from "solid-js";

import Bench from "~/components/bench/bench";
import { createGuideBeside } from "~/components/guide/beside";
import { Brand } from "~/components/header/brand";
import { HeaderActions } from "~/components/header/header-actions";
import { AppShell } from "~/components/ohmtools/app-shell";
import { Panel } from "~/components/ohmtools/panel";
import { Views } from "~/components/ohmtools/views";
import { Settings } from "~/components/settings/settings";
import { followColorScheme } from "~/lib/ohmtools/color-scheme";
import { catchOffer } from "~/lib/ohmtools/installing";
import { untilLoaded } from "~/lib/ohmtools/late";
import { createOffline } from "~/lib/ohmtools/updates";
import { SIMULATIONS } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { AppContext, createApp } from "~/state/app";
import { language, text } from "~/state/language";

import "./App.css";

const Measurement = lazy(() =>
  untilLoaded(() => import("~/components/measurement/measurement")),
);
const MapPanel = lazy(() =>
  untilLoaded(() => import("~/components/map/map-panel")),
);
const Guide = lazy(() => untilLoaded(() => import("~/components/guide/guide")));

const NAMES = {
  crystal: { long: "simCrystal", short: "simCrystalShort" },
  junction: { long: "simJunction", short: "simJunctionShort" },
  bipolar: { long: "simBipolar", short: "simBipolarShort" },
  mosfet: { long: "simMosfet", short: "simMosfet" },
} as const;
const ROOM_FOR_LONG_NAMES =
  "(width >= 70rem) and ((height >= 600px) or (orientation: portrait))";

followColorScheme();
catchOffer();
// Paper is light, and Chromium loses parts of a picture that is drawn anew for it: `print.css` turns its colours.
addEventListener("beforeprint", () =>
  document.documentElement.toggleAttribute(
    "data-drawn-dark",
    matchMedia("(prefers-color-scheme: dark)").matches,
  ),
);

export default function App() {
  const app = createApp();
  createOffline(`${import.meta.env.BASE_URL}sw.js`, { text });
  const { panels } = app;
  const isGuideBeside = createGuideBeside();
  const hasRoom = createMediaQuery(ROOM_FOR_LONG_NAMES);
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
            // Never cut: a large font grows only until all four names, some 12em together, fill the bar beside their padding.
            label: () => (
              <span class="narrow:text-[min(1em,calc((100vw-6rem-14px)/12.4))]">
                {text(NAMES[simulation][hasRoom() ? "long" : "short"])}
              </span>
            ),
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
        <Show when={isGuideBeside()}>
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
