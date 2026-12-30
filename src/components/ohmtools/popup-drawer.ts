// ohmtools/design: solid/src/components/ohmtools/popup-drawer.ts (copied by `ohmtools-design add`, do not edit)
import { controlAt } from "~/lib/ohmtools/controls";

/** The control the last press began on */
let pressed: Element | undefined;
window.addEventListener(
  "pointerdown",
  ({ target }) => (pressed = controlAt(target)),
  true,
);

/**
 * A phone's drawer comes under a mouse that still holds the button it opened from. UI SDK would take the release
 * for one on the entry there, as after drawing the mouse onto it: over the button it counts only as on the popup.
 */
window.addEventListener(
  "pointerup",
  (event) => {
    const { target } = event;
    // Let go outside the window, Firefox tells the document.
    if (!(target instanceof Element)) return;
    const popup = target.closest("[data-popup]");
    if (!pressed || !popup || popup === target || popup.contains(pressed))
      return;
    const { left, right, top, bottom } = pressed.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) return;
    event.stopImmediatePropagation();
    popup.dispatchEvent(new PointerEvent("pointerup", event));
  },
  true,
);
