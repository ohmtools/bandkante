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
import { allowed, changeByHand, limitOf } from "~/lib/limits";
import { lastUsed } from "~/lib/ohmtools/last-used";
import { easeInOut, wantsLessMotion } from "~/lib/ohmtools/motion";
import { hasSameValues, type Patch, type Settings } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";
import { type OfEach, ofEach } from "~/lib/storage";

import { text } from "./language";
import { tellAbout } from "./tell";

const GLIDE = 700;
/** A step that begins a process holds its setting before for a moment. */
const HOLD = 900;

const sayLimit = (limit: Limit) =>
  tellAbout(lastUsed()[0], text("limitReached"), {
    id: "limit",
    description: text(`limitReasons.${limit}`),
  });

/** One glide, told from all others */
export type Glide = object;

export interface SettingsState {
  /** Of the simulation shown, as far as limits and constants allow them */
  settings: Accessor<Settings>;
  /** What each simulation would show now */
  ofAll: () => OfEach<Settings>;
  /** By hand: as far as the limits allow, and says so */
  change: (patch: Patch) => void;
  /** From a preset or the reset: as from a link, and says what forbids it */
  replace: (settings: Settings) => void;
  /** From a link or a shadow */
  open: (simulation: Simulation, settings: Settings) => void;
  /** As a step of the guide does; `before` holds for a moment first */
  glideTo: (settings: Settings, before?: Settings) => Glide;
  /** The last one, on its way or arrived; null once something else has set the settings */
  glide: Accessor<Glide | null>;
  /** On the way to what a step sets first, and while that holds */
  isPreparing: Accessor<boolean>;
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
  const [isPreparing, setPreparing] = createSignal(false);
  const [glide, setGlide] = createSignal<Glide | null>(null);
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
    setPreparing(false);
  }
  function interrupt() {
    stop();
    setGlide(null);
  }
  function finish() {
    const [first, last] = [way?.to, after];
    if (first) open(simulation(), first);
    // The process of the step begins at what holds before it.
    if (first && last) flush();
    stop();
    if (last) open(simulation(), last);
  }
  onCleanup(() => clearTimeout(hold));

  return {
    settings,
    ofAll: () => ofEach((one) => allowed(one, wished()[one], constants())),
    change: (patch) => {
      interrupt();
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
    replace: (settings) => {
      interrupt();
      const limit = limitOf(simulation(), settings, constants());
      if (limit) sayLimit(limit);
      open(simulation(), settings);
    },
    open: (next, settings) => {
      // The simulation that is left keeps what its glide leads to.
      if (next !== simulation()) finish();
      interrupt();
      open(next, settings);
    },
    glideTo: (to, before) => {
      stop();
      const glide: Glide = {};
      setGlide(glide);
      way = { from: settings(), to: before ?? to, began: performance.now() };
      after = before && to;
      setPreparing(before !== undefined);
      if (wantsLessMotion()) finish();
      else addFrame();
      return glide;
    },
    glide,
    isPreparing,
    finish,
  };
}
