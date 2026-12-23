// ohmtools/design: shadcn/src/lib/ohmtools/motion.ts (copied by `ohmtools-design add`, do not edit)
import { flushSync } from "react-dom";

export function reducedMotion(): boolean {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export const EASE = "cubic-bezier(0.2, 0, 0, 1)";
export const DURATION_IN = 560;
export const DURATION_OUT = 400;

let running = 0;
let still = false;

const READY_WAIT_MS = 400;

// A popup of Base UI's, but no tooltip, or a dialog shown as a page.
const POPUP =
  "[data-base-ui-portal]:has([role=dialog], [role=alertdialog], [role=menu], [role=listbox]), [role=dialog]";
// Base UI leaves a select's list in the page once it was open.
const POPUP_AGAIN = "[data-slot=select-content][data-open]";

const opensPopup = ({ type, target, addedNodes }: MutationRecord) =>
  type === "attributes"
    ? (target as Element).matches(POPUP_AGAIN)
    : [...addedNodes].some((one) => one instanceof Element && one.matches(POPUP));

// The browser paints what moves over everything else, a popup opened meanwhile too.
function endAsPopupOpens(shown: ViewTransition) {
  const observer = new MutationObserver((changes) => {
    if (changes.some(opensPopup)) shown.skipTransition();
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributeFilter: ["data-open"],
  });
  void shown.finished.finally(() => observer.disconnect());
}

export function transition(kind: string, update: () => void, ready?: () => boolean): void {
  if (
    still ||
    typeof document.startViewTransition !== "function" ||
    document.visibilityState !== "visible" ||
    reducedMotion()
  ) {
    update();
    return;
  }
  const root = document.documentElement;
  const mine = ++running;
  root.dataset.transition = kind;
  const shown = document.startViewTransition(async () => {
    // React has to write the DOM inside this callback.
    flushSync(update);
    const start = Date.now();
    // A lazy page's first render is still its Suspense fallback.
    while (ready && !ready() && Date.now() - start < READY_WAIT_MS) {
      await new Promise((done) => setTimeout(done, 16));
    }
  });
  // A newer transition skips this one: only the last one clears the mark.
  void shown.finished.finally(() => {
    if (running === mine) delete root.dataset.transition;
  });
  shown.ready.catch(() => {});
  if (kind === "panel" || kind.startsWith("view-")) endAsPopupOpens(shown);
}

export function withoutMotion(action: () => void): void {
  still = true;
  try {
    flushSync(action);
  } finally {
    still = false;
  }
}

export type Change = { also?: () => void; motion?: boolean };

export function change(
  kind: string | null,
  update: () => void,
  { also, motion = true }: Change = {},
): void {
  const all = () => {
    update();
    also?.();
  };
  if (kind && motion) transition(kind, all);
  else all();
}

// `direction`: 1 from the right, -1 from the left, 0 only fades.
export function slideIn(
  element: Element,
  direction: -1 | 0 | 1,
  { distance = 24, delay = 0, duration = DURATION_IN } = {},
): void {
  if (still || reducedMotion()) return;
  element.animate(
    [
      { opacity: 0, transform: `translateX(${direction * distance}px)` },
      { opacity: 1, transform: "none" },
    ],
    { duration, delay, easing: EASE, fill: "backwards" },
  );
}

export function cubicBezier(x1: number, y1: number, x2: number, y2: number): (x: number) => number {
  // The curve's coordinate at parameter s (Bernstein form, P0 = 0, P3 = 1).
  const at = (s: number, p1: number, p2: number) =>
    3 * (1 - s) ** 2 * s * p1 + 3 * (1 - s) * s ** 2 * p2 + s ** 3;
  const slope = (s: number, p1: number, p2: number) =>
    3 * (1 - s) ** 2 * p1 + 6 * (1 - s) * s * (p2 - p1) + 3 * s ** 2 * (1 - p2);
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    // Newton's method, bisection where the curve is too flat for it.
    let s = x;
    for (let i = 0; i < 8; i++) {
      const d = slope(s, x1, x2);
      if (Math.abs(d) < 1e-6) break;
      const next = s - (at(s, x1, x2) - x) / d;
      if (next < 0 || next > 1) break;
      s = next;
    }
    if (Math.abs(at(s, x1, x2) - x) > 1e-6) {
      let lo = 0;
      let hi = 1;
      for (let i = 0; i < 40; i++) {
        s = (lo + hi) / 2;
        if (at(s, x1, x2) < x) lo = s;
        else hi = s;
      }
    }
    return at(s, y1, y2);
  };
}

export const ease = cubicBezier(0.2, 0, 0, 1);

export const easeInOut = (x: number) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
