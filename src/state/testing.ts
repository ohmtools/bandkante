import { createRoot, flush } from "solid-js";
import { afterEach, beforeEach, vi } from "vitest";
import { page } from "vitest/browser";

import { type AppState, createApp } from "./app";

/** WebKit allows 100 calls within ten seconds, for all tests of a file together. */
function openAddress(hash: string) {
  if (location.hash !== hash) history.replaceState(null, "", hash || " ");
}

/** The app's state without its components, with timers that run by hand */
export function appsByHand() {
  let dispose = () => {};
  beforeEach(async () => {
    await page.viewport(1440, 900);
    localStorage.clear();
    sessionStorage.clear();
    localStorage.setItem("bandkante:intro", "true");
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  });
  afterEach(() => {
    dispose();
    vi.useRealTimers();
    openAddress("");
  });

  /** As if the page were loaded anew */
  return function open(hash = ""): AppState {
    dispose();
    openAddress(hash);
    const app = createRoot((end) => {
      dispose = end;
      return createApp();
    });
    flush();
    return app;
  };
}

/** What an event does, with all that follows from it */
export function now<Result>(act: () => Result): Result {
  const result = act();
  flush();
  return result;
}

export const wait = (ms: number) => now(() => vi.advanceTimersByTime(ms));
