// ohmtools/design: solid/src/lib/ohmtools/text-stops.ts (copied by `ohmtools-design add`, do not edit)
import { controlsIn } from "./controls";

const SCROLLERS =
  "main, [data-section], [data-cover-scroller], [data-popup-scroller], [data-slot=table-container] > *";

const scrolls = (one: Element) =>
  one.scrollHeight > one.clientHeight ||
  (one.scrollWidth > one.clientWidth &&
    getComputedStyle(one).overflowX !== "hidden");

/**
 * Tab stops, too, at what scrolls and holds nothing it could stop at: from beside it no key would move its text.
 * `AppShell` starts it; the returned function ends it. `data-text-stop` keeps the element's own `tabindex`.
 */
export function stopAtTexts() {
  const stop = new AbortController();
  window.addEventListener(
    "keydown",
    ({ key }) => {
      if (key !== "Tab") return;
      for (const one of document.querySelectorAll<HTMLElement>(SCROLLERS)) {
        const isText = scrolls(one) && controlsIn(one).length === 0;
        const own = one.dataset.textStop;
        if (isText === (own !== undefined)) continue;
        if (isText) {
          one.dataset.textStop = one.getAttribute("tabindex") ?? "";
          one.tabIndex = 0;
        } else {
          delete one.dataset.textStop;
          if (own) one.setAttribute("tabindex", own);
          else one.removeAttribute("tabindex");
        }
      }
    },
    { capture: true, signal: stop.signal },
  );
  return () => stop.abort();
}
