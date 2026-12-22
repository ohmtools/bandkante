// ohmtools/design: shadcn/src/lib/ohmtools/use-back.ts (copied by `ohmtools-design add`, do not edit)
import { useEffect, useEffectEvent } from "react";
import { withoutMotion } from "@/lib/ohmtools/motion";
import { openLevel, type Layer } from "@/lib/ohmtools/page-history";

export function useBack(open: boolean, layer: Layer, back: (() => void) | undefined) {
  const onBack = useEffectEvent((seen: boolean) => {
    if (!back) return false;
    if (seen) withoutMotion(back);
    else back();
    return true;
  });
  useEffect(() => (open ? openLevel(layer, (seen) => onBack(seen)) : undefined), [open, layer]);
}
