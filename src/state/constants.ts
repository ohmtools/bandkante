import { type Accessor, createMemo, createSignal, untrack } from "solid-js";

import {
  type ChangedConstants,
  type Constant,
  type Constants,
  constantsWith,
  DEFAULTS,
  hasSameConstants,
} from "~/lib/constants";
import { constantsIn } from "~/lib/storage";

import { createStored, fromDevice } from "./stored";

export interface ConstantsState {
  all: Accessor<Constants>;
  changed: Accessor<ChangedConstants>;
  set: (key: Constant, value: number) => void;
  /** One, or all */
  reset: (key?: Constant) => void;
  /** All at once, as a shadow has them */
  replace: (changed: ChangedConstants) => void;
  /** Those of a link, `null` if those of the device count */
  open: (ofLink: ChangedConstants | null) => void;
}

const KEY = "bandkante:constants";

export const changedOfDevice = () => fromDevice(KEY, constantsIn);

/** `ofLink`: they hold in this tab in place of the stored ones, and so does what is changed in them. */
export function createConstants(
  ofLink: ChangedConstants | null,
): ConstantsState {
  const stored = createStored(KEY, constantsIn, { followsTabs: true });
  /** What the device has, also where the browser refuses to store it */
  const unlessStored = (ofLink: ChangedConstants | null) =>
    ofLink && hasSameConstants(ofLink, stored.value()) ? null : ofLink;
  const [own, setOwn] = createSignal(untrack(() => unlessStored(ofLink)));
  const changed = createMemo(() => own() ?? stored.value(), {
    equals: hasSameConstants,
  });

  const replace = (next: ChangedConstants) =>
    own() ? void setOwn(next) : stored.store(next);
  const without = (key: Constant) => {
    const { [key]: _, ...others } = changed();
    return others;
  };
  return {
    all: createMemo(() => constantsWith(changed())),
    changed,
    set: (key, value) =>
      replace(
        value === DEFAULTS[key] ? without(key) : { ...changed(), [key]: value },
      ),
    reset: (key) => replace(key ? without(key) : {}),
    replace,
    open: (ofLink) => void setOwn(unlessStored(ofLink)),
  };
}
