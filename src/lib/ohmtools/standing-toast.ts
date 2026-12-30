// ohmtools/design: solid/src/lib/ohmtools/standing-toast.ts (copied by `ohmtools-design add`, do not edit)
import type { ToastOptions } from "@ui-sdk/core/toast";
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal } from "solid-js";

import { toast } from "./toasts";

/**
 * A toast that stays until it is used or wiped away, and so has to speak the language shown. Raised again it
 * says so again.
 */
export function createStandingToast<Given>(
  id: string,
  say: (given: Given) => ToastOptions<JSX.Element>,
): (given: Given) => void {
  const [raised, setRaised] = createSignal<{ given: Given }>();
  createEffect(
    () => {
      const now = raised();
      return now && say(now.given);
    },
    (options) => {
      if (options)
        toast({
          ...options,
          id,
          duration: Infinity,
          onDismiss: (...about) => {
            setRaised(undefined);
            options.onDismiss?.(...about);
          },
        });
    },
  );
  return (given) => void setRaised({ given });
}
