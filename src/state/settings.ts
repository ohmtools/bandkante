import { useGlobalRAF } from "@solid-primitives/raf";
import {
  type Accessor,
  createMemo,
  createSignal,
  flush,
  onCleanup,
} from "solid-js";

import { between } from "~/lib/between";
import type { Constants } from "~/lib/constants";
import type { Limit } from "~/lib/device";
import { allowed, changeByHand } from "~/lib/limits";
import { easeInOut, wantsLessMotion } from "~/lib/ohmtools/motion";
import { toast } from "~/lib/ohmtools/toasts";
import { hasSameValues, type Patch, type Settings } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { type OfEach, ofEach } from "~/lib/storage";

import { text } from "./language";

const GLIDE = 700;
/** A step that begins a process holds its setting before for a moment. */
const HOLD = 900;

const sayLimit = (limit: Limit) =>
  void toast(text("limitReached"), {
    id: "limit",
    description: text(`limitReasons.${limit}`),
  });

export interface SettingsState {
  /** Of the simulation shown, as far as limits and constants allow them */
  settings: Accessor<Settings>;
  /** What each simulation would show now */
  ofAll: () => OfEach<Settings>;
  /** By hand: as far as the limits allow, and says so */
  change: (patch: Patch) => void;
  /** From a link or a shadow */
  open: (simulation: Simulation, settings: Settings) => void;
  /** As a step of the guide does; `before` holds for a moment first */
  glideTo: (settings: Settings, before?: Settings) => void;
  /** Where a glide leads counts at once. */
  finish: () => void;
}

export function createSettings(options: {
  simulation: Accessor<Simulation>;
  constants: Accessor<Constants>;
  start: OfEach<Settings>;
}): SettingsState {
  const { simulation, constants } = options;
  /** They stay when constants forbid them, and count again once these are reset. */
  const [wished, setWished] = createSignal(options.start);
  const settings = createMemo(() =>
    allowed(simulation(), wished()[simulation()], constants()),
  );
  const open = (simulation: Simulation, settings: Settings) =>
    void setWished((all) => ({ ...all, [simulation]: settings }));

  let way: { from: Settings; to: Settings; began: number } | undefined;
  let after: Settings | undefined;
  let hold = 0;
  const [, addFrame, removeFrame] = useGlobalRAF()((now) => {
    if (!way) return;
    // The first frame's time can be earlier than the call.
    const share = Math.max(0, now - way.began) / GLIDE;
    const { from, to } = way;
    const k = share < 1 ? easeInOut(share) : 1;
    open(simulation(), between(simulation(), from, to, k, constants()));
    if (share >= 1) arrive();
  }, true);
  function arrive() {
    way = undefined;
    removeFrame();
    if (after) hold = window.setTimeout(finish, HOLD);
  }
  function stop() {
    way = undefined;
    after = undefined;
    removeFrame();
    clearTimeout(hold);
  }
  function finish() {
    const [first, last] = [way?.to, after];
    stop();
    if (first) open(simulation(), first);
    if (!last) return;
    // The process of the step begins at what holds before it.
    flush();
    open(simulation(), last);
  }
  onCleanup(stop);

  return {
    settings,
    ofAll: () => ofEach((one) => allowed(one, wished()[one], constants())),
    change: (patch) => {
      stop();
      const shown = settings();
      const wanted = { ...shown, ...patch } as Settings;
      if (hasSameValues(shown, wanted)) return;
      const { settings: next, limit } = changeByHand(
        simulation(),
        shown,
        wanted,
        constants(),
      );
      if (limit) sayLimit(limit);
      open(simulation(), next);
    },
    open: (simulation, settings) => {
      stop();
      open(simulation, settings);
    },
    glideTo: (to, before) => {
      stop();
      way = { from: settings(), to: before ?? to, began: performance.now() };
      after = before && to;
      if (wantsLessMotion()) finish();
      else addFrame();
    },
    finish,
  };
}
