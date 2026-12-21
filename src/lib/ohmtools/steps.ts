// ohmtools/design: shadcn/src/lib/ohmtools/steps.ts (copied by `ohmtools-design add`, do not edit)
import { useSyncExternalStore } from "react";

export const COMPACT_QUERY = "(width >= 40rem), (height < 600px) and (orientation: landscape)";
export const WIDE_QUERY = "(width >= 64rem)";
export const SHORT_QUERY = "(height < 600px) and (orientation: landscape)";
export const HOVER_QUERY = "(hover: hover)";
export const COARSE_QUERY = "(pointer: coarse)";
export const TWO_PANELS_QUERY = "(width >= 100rem)";

export type Step = "narrow" | "compact" | "wide";

export function currentStep(): Step {
  if (matchMedia(WIDE_QUERY).matches) return "wide";
  return matchMedia(COMPACT_QUERY).matches ? "compact" : "narrow";
}

export function watchStep(onChange: () => void): () => void {
  const queries = [matchMedia(WIDE_QUERY), matchMedia(COMPACT_QUERY)];
  for (const query of queries) query.addEventListener("change", onChange);
  return () => {
    for (const query of queries) query.removeEventListener("change", onChange);
  };
}

export function useStep(): Step {
  return useSyncExternalStore(watchStep, currentStep, () => "narrow");
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = matchMedia(query);
      list.addEventListener("change", onChange);
      return () => list.removeEventListener("change", onChange);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
