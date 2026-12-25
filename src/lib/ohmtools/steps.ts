// ohmtools/design: solid/src/lib/ohmtools/steps.ts (copied by `ohmtools-design add`, do not edit)
import { makeMediaQueryListener } from "@solid-primitives/media";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { type Accessor, createSignal } from "solid-js";

export type Step = "narrow" | "compact" | "wide";

/** The style sheet's variants say the same. */
export const QUERIES = {
  compact: "(width >= 40rem), (height < 600px) and (orientation: landscape)",
  wide: "(width >= 64rem)",
  short: "(height < 600px) and (orientation: landscape)",
  twoPanels: "(width >= 100rem)",
  hover: "(hover: hover)",
  coarse: "(pointer: coarse)",
} as const;

/** The step just now, for event handlers and before the first render */
export const currentStep = (): Step =>
  matchMedia(QUERIES.wide).matches
    ? "wide"
    : matchMedia(QUERIES.compact).matches
      ? "compact"
      : "narrow";

/** The step of the window, following changes: one signal for all, so that nobody lags behind */
export const createStep: () => Accessor<Step> = createSingletonRoot(() => {
  const [step, setStep] = createSignal(currentStep());
  // Of two queries that change at once the first event says all.
  for (const query of [QUERIES.wide, QUERIES.compact])
    makeMediaQueryListener(query, () => setStep(currentStep()));
  return step;
});
