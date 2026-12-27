import { makeEventListener } from "@solid-primitives/event-listener";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { createSignal, flush } from "solid-js";

/** Whether the page is printed, from before its sheets are counted until the window has its width again */
export const createIsPrinted = createSingletonRoot(() => {
  const [isPrinted, setPrinted] = createSignal(false);
  // Chromium counts the sheets before the queries change, and drops what a change then moves behind the last one.
  makeEventListener(window, "beforeprint", () => {
    setPrinted(true);
    flush();
  });
  // The event comes before the window has its width again, a frame after it.
  makeEventListener(window, "afterprint", () =>
    requestAnimationFrame(() => setPrinted(false)),
  );
  return isPrinted;
});
