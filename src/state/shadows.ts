import { type Accessor, createMemo } from "solid-js";

import { constantsWith } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import { toast } from "~/lib/ohmtools/toasts";
import type { Simulation } from "~/lib/settings";
import {
  type Colour,
  freeColour,
  MOST_SHADOWS,
  refusalOf,
  restored,
  type Shadow,
} from "~/lib/shadows";
import { shadowsIn } from "~/lib/storage";

import type { ConstantsState } from "./constants";
import { text } from "./language";
import type { SettingsState } from "./settings";
import { createStored } from "./stored";

/** How long a toast stays that offers to undo, in milliseconds */
const OFFERED_FOR = 8000;

/** A shadow as lens and charts draw it */
export interface ShadowState {
  colour: Colour;
  state: State;
}

const states = new WeakMap<Shadow, State>();

function stateOf(simulation: Simulation, shadow: Shadow): State {
  const known = states.get(shadow);
  if (known) return known;
  const state = solved(
    simulation,
    shadow.params,
    constantsWith(shadow.constants),
  );
  states.set(shadow, state);
  return state;
}

export function createShadows(options: {
  simulation: Accessor<Simulation>;
  settings: SettingsState;
  constants: ConstantsState;
}) {
  const { simulation, settings, constants } = options;
  const all = createStored("bandkante:shadows", shadowsIn, {
    followsTabs: true,
  });
  const list = createMemo(() => all.value()[simulation()]);
  const store = (next: readonly Shadow[], of = simulation()) =>
    all.store({ ...all.value(), [of]: next });
  const now = () => ({
    params: settings.settings(),
    constants: constants.changed(),
  });
  const refusal = createMemo(() => {
    const reason = refusalOf(list(), now());
    return reason && text(reason, { n: String(MOST_SHADOWS) });
  });

  /** Deletes these, and offers to bring them back. */
  const remove = (deleted: readonly Shadow[], message: string) => {
    const [of, before] = [simulation(), list()];
    if (!deleted.length) return;
    store(before.filter((shadow) => !deleted.includes(shadow)));
    toast(message, {
      duration: OFFERED_FOR,
      action: {
        label: text("undo"),
        onAction: () => {
          const next = restored(all.value()[of], deleted, before);
          store(next, of);
          if (deleted.some((it) => refusalOf(next, it) === "shadowsFull"))
            toast(text("shadowsFull", { n: String(MOST_SHADOWS) }), {
              id: "shadow",
            });
        },
      },
    });
  };

  return {
    /** Of the simulation shown */
    list,
    states: createMemo((): readonly ShadowState[] =>
      list().map((shadow) => ({
        colour: shadow.color,
        state: stateOf(simulation(), shadow),
      })),
    ),
    /** Why the present setting cannot be frozen */
    refusal,
    freeze: () => {
      const reason = refusal();
      if (reason) return void toast(reason, { id: "shadow" });
      // `randomUUID` exists behind https only.
      const id = Math.random().toString(36).slice(2);
      store([...list(), { id, ...now(), color: freeColour(list()) }]);
    },
    setColour: (id: string, color: Colour) =>
      store(
        list().map((shadow) =>
          shadow.id === id ? { ...shadow, color } : shadow,
        ),
      ),
    remove: (id: string) =>
      remove(
        list().filter((shadow) => shadow.id === id),
        text("shadowDeleted"),
      ),
    clear: () => remove(list(), text("shadowsDeleted")),
    /** Its settings and its constants, as by hand */
    apply: (shadow: Shadow) => {
      constants.replace(shadow.constants);
      settings.open(simulation(), shadow.params);
    },
  };
}
