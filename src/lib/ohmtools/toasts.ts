// ohmtools/design: solid/src/lib/ohmtools/toasts.ts (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { createToaster } from "@ui-sdk/core/toast";

/**
 * Raises a toast from anywhere, as UI SDK describes it: `toast("Saved")`, `toast.success(…)`,
 * `action`, `onDismiss`. One with `duration: Infinity` has a button to close it.
 */
export const toast = createToaster<JSX.Element>();

/** The same in the middle of an edge instead of the corner, for a message about the whole app */
export const centeredToast = {
  top: createToaster<JSX.Element>(),
  bottom: createToaster<JSX.Element>(),
};
