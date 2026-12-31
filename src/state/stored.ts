import { makeEventListener } from "@solid-primitives/event-listener";
import { createLocalStorage } from "@ui-sdk/core";
import { type Accessor, createSignal, onCleanup } from "solid-js";

import type { Simulation } from "~/lib/settings";
import type { OfEach } from "~/lib/storage";

export interface Stored<T> {
  value: Accessor<T>;
  /** For now only, as a link does */
  set: (value: T) => void;
  store: (value: T) => void;
}

export const fromDevice = <T>(key: string, read: (text: string | null) => T) =>
  read(createLocalStorage(key).get());

/**
 * What this device remembers. Nothing that was only read is written: two versions of the app in two
 * tabs would answer each other forever.
 */
export function createStored<T>(
  key: string,
  read: (text: string | null) => T,
  options: { start?: T; followsTabs?: boolean } = {},
): Stored<T> {
  const storage = createLocalStorage(key);
  const [value, setValue] = createSignal(
    () => options.start ?? read(storage.get()),
  );
  const set = (next: T) => void setValue(() => next);

  if (options.followsTabs) {
    onCleanup(storage.subscribe((text) => set(read(text))));
    // WebKit may drop the events of a page that sleeps in the history. What stands there unchanged may
    // be older than the page: the browser can refuse to store.
    let before: string | null;
    makeEventListener(window, "pagehide", () => (before = storage.get()));
    makeEventListener(window, "pageshow", ({ persisted }) => {
      const now = storage.get();
      if (persisted && now !== before) set(read(now));
    });
  }

  return {
    value,
    set,
    store: (next) => {
      storage.set(JSON.stringify(next));
      set(next);
    },
  };
}

/** The same for each simulation. A choice for one leaves the others as the device has them: here they may be those of a link, or older than those of another tab. */
export function createStoredOfEach<T>(
  key: string,
  read: (text: string | null) => OfEach<T>,
  options: { start?: OfEach<T> } = {},
) {
  const stored = createStored(key, read, options);
  return {
    ...stored,
    choose: (simulation: Simulation, one: T) => {
      const shown = { ...stored.value(), [simulation]: one };
      stored.store({ ...fromDevice(key, read), [simulation]: one });
      stored.set(shown);
    },
  };
}
