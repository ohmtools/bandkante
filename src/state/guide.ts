import { makeEventListener } from "@solid-primitives/event-listener";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from "solid-js";

import { GUIDE, type Step } from "~/lib/guide";
import type { Lens } from "~/lib/lenses";
import type { Panels } from "~/lib/ohmtools/open-state";
import { hasSameValues, settingsWith } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { type OfEach, ofEach, type PanelName } from "~/lib/storage";
import { EFFECTS } from "~/lib/texts/effects";
import { writtenReference } from "~/lib/texts/references";

import { language } from "./language";
import type { SettingsState } from "./settings";

/** What a modal dialog makes of the page behind it */
const COVERED = "main[inert], main > [inert]";
const FIELDS = "input:not([type=range]), textarea, select, [contenteditable]";

export function createGuide(options: {
  simulation: Accessor<Simulation>;
  settings: SettingsState;
  panels: Panels<PanelName>;
  setLens: (lens: Lens) => void;
  setChart: (chart: string) => void;
  /** Starts the thought experiment */
  think: () => void;
}) {
  const { simulation, settings, panels } = options;
  const [places, setPlaces] = createSignal<OfEach<number>>(ofEach(() => 0));
  const index = createMemo(() => places()[simulation()]);
  const steps = createMemo(() => GUIDE[simulation()]);
  const step = createMemo(() => steps()[index()]);

  /** Everything: what the step does not name returns to its start. */
  function apply({ key, set, before, lens, chart }: Step) {
    const of = (set: Step["set"]) => settingsWith(simulation(), set);
    settings.glideTo(of(set), before && of(before));
    if (lens) options.setLens(lens);
    if (chart) options.setChart(chart);
    if (key === "thoughtExperiment") options.think();
  }
  const go = (index: number) => {
    if (index < 0 || index >= steps().length) return;
    setPlaces((all) => ({ ...all, [simulation()]: index }));
    apply(steps()[index]);
  };
  const [next, back] = [() => go(index() + 1), () => go(index() - 1)];

  makeEventListener(window, "keydown", (event) => {
    const { key, altKey, ctrlKey, metaKey, shiftKey, target } = event;
    const isMeant = altKey && !ctrlKey && !metaKey && !shiftKey;
    const isTyping = target instanceof Element && target.closest(FIELDS);
    if (!isMeant || isTyping || !panels.isOpen("guide")) return;
    if (key !== "ArrowRight" && key !== "ArrowLeft") return;
    // Alt and ← would leave the app.
    event.preventDefault();
    if (document.querySelector(COVERED)) return;
    (key === "ArrowRight" ? next : back)();
  });

  /** While the measurement stands in the guide's place: the open panels, itself too */
  let instead: readonly PanelName[] | undefined;
  createEffect(panels.open, (open) => {
    const before = instead;
    if (!before) return;
    const isAnotherOpened = open.some((panel) => !before.includes(panel));
    const isClosed = !open.includes("measure");
    instead = isAnotherOpened || isClosed ? undefined : open;
    // An effect cannot show it: showing flushes.
    if (isClosed && !isAnotherOpened)
      queueMicrotask(() => panels.show("guide", { still: true }));
  });

  return {
    step,
    /** "S. 43", for a step that shows an effect of the lecture notes */
    reference: () =>
      writtenReference(EFFECTS[simulation()][step().key] ?? {}, language()),
    /** From 0 */
    index,
    count: () => steps().length,
    next,
    back,
    apply: () => apply(step()),
    /** The step tells of a process, and its setting stands. */
    tellsProcess: createMemo(() => {
      const { before, set } = step();
      const own = settingsWith(simulation(), set);
      return before !== undefined && hasSameValues(settings.settings(), own);
    }),
    /** The step names a chart that is not in view. */
    offersChart: createMemo(
      () => step().chart !== undefined && !panels.isOpen("measure"),
    ),
    showChart: () => {
      const { chart } = step();
      if (!chart) return;
      settings.finish();
      options.setChart(chart);
      instead = panels.isOpen("guide")
        ? [...panels.open().filter((panel) => panel !== "guide"), "measure"]
        : undefined;
      panels.show("measure");
    },
  };
}
