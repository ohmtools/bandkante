import { createSingletonRoot } from "@solid-primitives/rootless";
import { createMemo } from "solid-js";

import { createStep } from "~/lib/ohmtools/steps";
import { createIsPrinted } from "~/lib/ohmtools/printing";

/** Whether the guide is a column beside the bench, or a card in it. A sheet is narrower than the window: what is open would close while it is printed. */
export const createGuideBeside = createSingletonRoot(() => {
  const step = createStep();
  const isPrinted = createIsPrinted();
  return createMemo<boolean>((before) =>
    isPrinted() && before !== undefined ? before : step() === "wide",
  );
});
