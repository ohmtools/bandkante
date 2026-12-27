// ohmtools/design: solid/src/lib/ohmtools/standing-toast.ts (copied by `ohmtools-design add`, do not edit)
import type { ToastOptions } from "@ui-sdk/core/toast";
import type { JSX } from "@solidjs/web";
import { createEffect, createMemo, createSignal } from "solid-js";

import { toast } from "./toasts";

type Raised<Given> = { given: Given };

/**
 * A toast that stays until it is used or wiped away, and so has to speak the language shown. Raised again it
 * says so again. The returned function takes it back, and what it had taken the place of is said again.
 */
export function createStandingToast<Given>(
  id: string,
  say: (given: Given) => ToastOptions<JSX.Element>,
): (given: Given) => () => void {
  const [raised, setRaised] = createSignal<readonly Raised<Given>[]>([]);
  const shown = createMemo(() => raised().at(-1));
  createEffect(
    () => {
      const now = shown();
      return now && say(now.given);
    },
    (options) => {
      if (!options) toast.dismiss(id);
      else
        toast({
          ...options,
          id,
          duration: Infinity,
          onDismiss: (...about) => {
            setRaised([]);
            options.onDismiss?.(...about);
          },
        });
    },
  );
  return (given) => {
    const one = { given };
    setRaised((others) => [...others, one]);
    return () => void setRaised((all) => all.filter((other) => other !== one));
  };
}
