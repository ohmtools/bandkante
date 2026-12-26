import { makeEventListener } from "@solid-primitives/event-listener";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { createMemo, createSignal } from "solid-js";

import { createStep } from "~/lib/ohmtools/steps";

/** Whether the guide is a column beside the bench, or a card in it. A sheet is narrower than the window: what is open would close while it is printed. */
export const createGuideBeside = createSingletonRoot(() => {
  const step = createStep();
  const [isPrinted, setPrinted] = createSignal(false);
  makeEventListener(window, "beforeprint", () => void setPrinted(true));
  // The event comes before the window has its width again, a frame after it.
  makeEventListener(window, "afterprint", () =>
    requestAnimationFrame(() => setPrinted(false)),
  );
  return createMemo<boolean>((before) =>
    isPrinted() && before !== undefined ? before : step() === "wide",
  );
});
