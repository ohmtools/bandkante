// ohmtools/design: solid/src/components/ohmtools/popup-drawer.ts (copied by `ohmtools-design add`, do not edit)
import {
  type Accessor,
  createEffect,
  createMemo,
  createRoot,
  createSignal,
} from "solid-js";
import { controlAt } from "~/lib/ohmtools/controls";

/** The control under a press, until that is over with its click */
const [pressed, setPressed] = createRoot(() => createSignal<Element>());
let timer: ReturnType<typeof setTimeout> | undefined;
window.addEventListener(
  "pointerdown",
  ({ target }) => {
    clearTimeout(timer);
    setPressed(controlAt(target));
  },
  true,
);
for (const type of ["pointerup", "pointercancel"])
  window.addEventListener(
    type,
    () => (timer = setTimeout(() => setPressed(undefined))),
    true,
  );

/**
 * A phone's drawer comes under a mouse that still holds the button it opened from. UI SDK would take the release
 * for one on the entry there, as after drawing the mouse onto it: over the button it counts only as on the popup.
 */
window.addEventListener(
  "pointerup",
  (event) => {
    const opener = pressed();
    const { target } = event;
    // Let go outside the window, Firefox tells the document.
    if (!(target instanceof Element)) return;
    const popup = target.closest("[data-popup]");
    if (!opener || !popup || popup === target || popup.contains(opener)) return;
    const { left, right, top, bottom } = opener.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < left || x > right || y < top || y > bottom) return;
    event.stopImmediatePropagation();
    popup.dispatchEvent(new PointerEvent("pointerup", event));
  },
  true,
);

/** As UI SDK itself: what speaks up goes on doing so. */
const SPEAKS =
  "[data-slot=toast-region], [aria-live], [role=status], [role=alert], [role=log], output";

/** Their parts are made `inert`: a page opened meanwhile makes these `inert` itself, and for longer. */
const IN_PARTS = "main, header";

/** Makes all but `one` and what speaks `inert`; the returned function ends it. */
function makeRestInert(one: Element) {
  const rest = (within: Element): Element[] =>
    [...within.children].flatMap((other) => {
      if (other === one || other.matches(SPEAKS)) return [];
      const isKept =
        other.contains(one) ||
        other.matches(IN_PARTS) ||
        other.querySelector(`${IN_PARTS}, ${SPEAKS}`);
      return isKept ? rest(other) : [other];
    });
  const changed = rest(document.body).filter(
    (other) => !other.hasAttribute("inert"),
  );
  for (const other of changed) other.toggleAttribute("inert", true);
  return () => {
    for (const other of changed) other.removeAttribute("inert");
  };
}

/**
 * Keeps everything under a drawer out of reach: UI SDK leaves its button free, and all else, too, if a menu turns
 * into a drawer while it is open.
 */
export function coverRest(
  drawer: () => Element | undefined,
  isOnTop: Accessor<boolean>,
) {
  // Not before the press is over that has opened it: its click still goes to the button.
  const covers = createMemo<boolean>(
    (before) => isOnTop() && (before || !pressed()),
  );
  createEffect(covers, (covers) => {
    const element = drawer();
    return covers && element ? makeRestInert(element) : undefined;
  });
}
