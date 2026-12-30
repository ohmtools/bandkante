import { Wrench } from "@lucide/solid";
import { Portal } from "@solidjs/web";
import {
  createMemo,
  createSignal,
  lazy,
  Loading,
  onSettled,
  Show,
} from "solid-js";

import { Device } from "~/components/device/device";
import { createGuideBeside } from "~/components/guide/beside";
import { Lens } from "~/components/lens/lens";
import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { Button } from "~/components/ui/button";
import { Wires } from "~/components/wires/wires";
import { untilLoaded } from "~/lib/ohmtools/late";
import { focusQuietly } from "~/lib/ohmtools/last-used";
import { placesOf } from "~/lib/places";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { Badges } from "./badges";
import { BENCHES, type Regions } from "./benches";
import { Dimensions } from "./dimensions";
import { keepSwipesOffHandles } from "./edge";
import { Handles } from "./handles";
import { Head } from "./head";
import { followClockKeys } from "./keys";
import { LensRow } from "./lens-row";
import { Links } from "./links";
import { keepFocus, showFocused } from "./moving";
import { SimulationContext, useSimulation } from "./simulation";
import { Source } from "./sources";
import { createBenchStep } from "./step";
import { Thermometer } from "./thermometer";
import { Tiles } from "./tiles";
import { TimeControls } from "./time-controls";
import { timeSlot } from "./time-slot";

import "./bench.css";

const GuideCard = lazy(() =>
  untilLoaded(() => import("~/components/guide/guide-card")),
);

/** The device, its lens and everything one touches there. Each simulation has a new one. */
export default function Bench() {
  const app = useApp();
  return (
    <Show when={app.simulation()} keyed>
      {(simulation) => (
        <SimulationContext value={simulation}>
          <BenchOfOne />
        </SimulationContext>
      )}
    </Show>
  );
}

/** A process counts anew at every frame, but few move an edge by what one can see. */
const looksSame = (some: Regions, others: Regions) =>
  some.every(({ u1 }, i) => Math.abs(u1 - others[i].u1) < 2e-4);

/** Tells that what stands beside it is in the document. */
function Arriving(props: { onArrived: () => void }) {
  onSettled(() => props.onArrived());
  return null;
}

function BenchOfOne() {
  const app = useApp();
  const { sources } = BENCHES[useSimulation()];
  const hasGate = useSimulation() === "mosfet";
  const step = createBenchStep();
  const isGuideBeside = createGuideBeside();
  const isBehindButton = () => step() === "narrow" || step() === "short";
  const regions = createMemo(() => placesOf(app.moment()).regions, {
    equals: looksSame,
  });
  let bench!: HTMLDivElement;

  // Each of these is there once. It changes its place with the step, and keeps its text, its focus and its popups.
  const gate = hasGate && (
    <Source parameter="UGS" hasSigns={isBehindButton()} />
  );
  const environment = (
    <div
      data-setup=""
      class="flex gap-3 narrow:contents compact:flex-[1_1_min-content] compact:items-center wide:min-h-0 wide:flex-col wide:items-stretch short:flex-none short:flex-col short:items-stretch short:gap-4"
    >
      <Thermometer isVertical={step() === "wide"} />
      <Tiles />
      <Links />
    </div>
  );
  const head = <Head gate={!isBehindButton() && gate} />;
  const time = <TimeControls />;

  const [isSetupOpen, setSetupOpen] = createSignal(false);
  let bar!: HTMLDivElement;
  const bringFocus = keepFocus(step, {
    isBehindButton,
    onMoved: setSetupOpen,
    onLost: () => bar.querySelector("button")?.focus(),
  });

  const focusDevice = () =>
    focusQuietly(bench.querySelector(".bench-device [role=group]")!);
  showFocused(() => bench);
  keepSwipesOffHandles();
  followClockKeys(() => bench);

  return (
    <div ref={bench} class="bench">
      <Wires />
      <div ref={bar} class="bench-bar @container/bar">
        <Show when={isBehindButton()} fallback={environment}>
          <PopupPopover
            title={text("setup")}
            align="start"
            open={isSetupOpen()}
            onOpenChange={setSetupOpen}
            class="gap-4 short:grid short:w-[min(44rem,calc(100vw-2rem))] short:grid-cols-2 short:gap-x-8"
            trigger={(trigger) => (
              <Button
                {...trigger}
                variant="outline"
                size="sm"
                aria-label={text("setup")}
                class="h-8"
              >
                <Wrench />
                <span class="@max-[19rem]/bar:hidden">{text("setup")}</span>
              </Button>
            )}
          >
            <Arriving onArrived={bringFocus} />
            {environment}
            {head}
          </PopupPopover>
        </Show>
        <Show when={step() === "wide" && timeSlot()} fallback={time}>
          {(slot) => <Portal mount={slot()}>{time}</Portal>}
        </Show>
      </div>
      <Show when={!isBehindButton()}>{head}</Show>
      <Show when={!isGuideBeside() && app.panels.isOpen("guide")}>
        <div class="bench-guide">
          <Loading>
            <GuideCard onClosed={focusDevice} />
          </Loading>
        </div>
      </Show>
      <div class="bench-device relative">
        <Device />
        <Show when={app.thought() === null}>
          <Handles regions={regions()} />
        </Show>
      </div>
      <Dimensions regions={regions()} />
      <LensRow />
      <div class="bench-lens relative">
        <Lens />
      </div>
      <Badges />
      <div class="bench-sources">
        <Source parameter={sources[0]} hasSigns />
        {isBehindButton() && gate}
        <Show when={sources[1]}>
          {(parameter) => <Source parameter={parameter()} hasSigns />}
        </Show>
      </div>
    </div>
  );
}
