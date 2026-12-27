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
 * `AppShell` starts it; the returned function ends it.
 */
export function stopAtTexts() {
  const stop = new AbortController();
  const before = new WeakMap<Element, string | null>();
  window.addEventListener(
    "keydown",
    ({ key }) => {
      if (key !== "Tab") return;
      for (const one of document.querySelectorAll<HTMLElement>(SCROLLERS)) {
        const isText = scrolls(one) && controlsIn(one).length === 0;
        if (isText === before.has(one)) continue;
        if (isText) {
          before.set(one, one.getAttribute("tabindex"));
          one.tabIndex = 0;
        } else {
          const own = before.get(one);
          before.delete(one);
          if (own) one.setAttribute("tabindex", own);
          else one.removeAttribute("tabindex");
        }
      }
    },
    { capture: true, signal: stop.signal },
  );
  return () => stop.abort();
}
