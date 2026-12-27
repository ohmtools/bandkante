// ohmtools/design: solid/src/lib/ohmtools/double-press.ts (copied by `ohmtools-design add`, do not edit)
const TIME = 500;
const DISTANCE = 16;

/** What comes and goes as a whole: popups in `body`, in the shell what is marked */
const SURFACE = "[data-surface], body > *";
const POPUP = "[data-popup][data-open]";

type Press = {
  /** None beside a popup, where all is `inert`. That comes a moment after the popup, so ask for that, too. */
  surface: Element | null;
  popups: readonly Element[];
  x: number;
  y: number;
  /** When the app was done with it, `Infinity` until it is: who waits for a busy one presses again. */
  time: number;
};

const at = ({ target, clientX: x, clientY: y }: PointerEvent): Press => ({
  surface: (target as Element).closest(SURFACE),
  popups: [...document.querySelectorAll(POPUP)],
  x,
  y,
  time: performance.now(),
});

const isSecondOf = (first: Press, { x, y, time }: Press) =>
  time - first.time < TIME && Math.hypot(x - first.x, y - first.y) < DISTANCE;

const isOnSame = (first: Press, { surface, popups }: Press) =>
  surface === first.surface &&
  popups.every((one) => first.popups.includes(one)) &&
  (surface !== null || popups.length === first.popups.length);

/**
 * The second half of a double press counts only on the surface the first half was on, not on what that
 * has opened or uncovered, and a held key only where it went down. `AppShell` starts it; the returned function ends it.
 */
export function watchPresses() {
  let first: Press | undefined;
  let ignored = false;
  const follow = (event: Event) => {
    if (event.type === "pointerdown") {
      const now = at(event as PointerEvent);
      ignored =
        first !== undefined && isSecondOf(first, now) && !isOnSame(first, now);
      if (!ignored) first = now;
    }
    // A key makes a click, too.
    if (event.type === "click" && (event as MouseEvent).detail === 0) return;
    if (ignored) {
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (event.type === "click" && first) {
      const press = first;
      press.time = Infinity;
      setTimeout(() => (press.time = performance.now()));
    }
  };
  let wentDown: EventTarget | null = null;
  // A held key would press what it has opened, too, and then its opener again. Enter does so even if it is not
  // held: its `keypress` goes to what has the focus by then.
  const followKey = (event: KeyboardEvent) => {
    if (event.type === "keydown" && !event.repeat) wentDown = event.target;
    if (["Enter", " "].includes(event.key) && event.target !== wentDown) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  };
  const stop = new AbortController();
  for (const type of ["keydown", "keypress"] as const)
    window.addEventListener(type, followKey, {
      capture: true,
      signal: stop.signal,
    });
  for (const type of [
    "pointerdown",
    "mousedown",
    "pointerup",
    "mouseup",
    "click",
  ])
    window.addEventListener(type, follow, {
      capture: true,
      signal: stop.signal,
    });
  return () => stop.abort();
}
