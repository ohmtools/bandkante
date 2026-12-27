// ohmtools/design: solid/src/lib/ohmtools/bottom-bar.ts (copied by `ohmtools-design add`, do not edit)
import { currentStep } from "./steps";

/**
 * The class of a bar at a phone's bottom edge: toasts stand on it, not over it. Of several the last in
 * the document counts, a covered one (`inert`) does not.
 */
export const BOTTOM_BAR =
  "is-bottom-bar narrow:not-in-[[inert]]:not-[[inert]]:[anchor-name:--bottom-bar]";

/** The bar that counts now, as `BOTTOM_BAR` and `popup.css` name it, for browsers without anchors */
export const bottomBar = () =>
  currentStep() === "narrow"
    ? [
        ...document.querySelectorAll<HTMLElement>(
          ".is-bottom-bar, [data-popup]:not([data-page])",
        ),
      ].findLast((one) => !one.closest("[inert]") && one.getClientRects()[0])
    : undefined;

/** How far it reaches up from the window's bottom edge, a drawer once it has come in */
export const heightOf = (bar: HTMLElement) =>
  document.documentElement.clientHeight -
  ("popup" in bar.dataset ? bar.offsetTop : bar.getBoundingClientRect().top);
