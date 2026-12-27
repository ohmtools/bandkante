import { makeEventListener } from "@solid-primitives/event-listener";
import { makeMediaQueryListener } from "@solid-primitives/media";
import { createSingletonRoot } from "@solid-primitives/rootless";
import { type Accessor, createSignal, flush } from "solid-js";

import { currentStep, QUERIES, type Step } from "~/lib/ohmtools/steps";

/** A low window is a step of its own here, however wide it is. */
export type BenchStep = Step | "short";

const currentBenchStep = (): BenchStep => {
  if (matchMedia("print").matches) return "compact";
  return matchMedia(QUERIES.short).matches ? "short" : currentStep();
};

/** One signal for all, so that nobody lags behind. On paper the bench is always the compact one. */
export const createBenchStep: () => Accessor<BenchStep> = createSingletonRoot(
  () => {
    const [step, setStep] = createSignal(currentBenchStep());
    const follow = () => void setStep(currentBenchStep());
    for (const query of ["print", QUERIES.short, QUERIES.wide, QUERIES.compact])
      makeMediaQueryListener(query, follow);
    // Chromium counts the sheets before the queries change, and drops what a change then moves behind the last one.
    makeEventListener(window, "beforeprint", () => {
      setStep("compact");
      flush();
    });
    // The event comes before the window has its width again, a frame after it.
    makeEventListener(window, "afterprint", () =>
      requestAnimationFrame(follow),
    );
    return step;
  },
);
