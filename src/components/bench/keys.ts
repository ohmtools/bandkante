import { makeEventListener } from "@solid-primitives/event-listener";

import { useApp } from "~/state/app";

/** Where a key has its own meaning */
const OWN =
  "input, textarea, select, [contenteditable], [role=menu], [role=dialog], [data-popup]";
const PRESSED_BY_SPACE = "button, a, summary, [role=tab]";

/** Space pauses, comma and period step, wherever the focus is. */
export function followClockKeys(bench: () => HTMLElement) {
  const { clock } = useApp();
  makeEventListener(document, "keydown", (event) => {
    if (event.defaultPrevented) return;
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as Element;
    if (target.closest(OWN) || bench().closest("[inert]")) return;
    if (event.key === "," || event.key === ".")
      clock.step(event.key === "," ? -1 : 1);
    else if (event.key === " " && !target.closest(PRESSED_BY_SPACE)) {
      // Else the bench would scroll.
      event.preventDefault();
      if (!event.repeat) clock.toggle();
    }
  });
}
