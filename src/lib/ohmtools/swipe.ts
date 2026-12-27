// ohmtools/design: solid/src/lib/ohmtools/swipe.ts (copied by `ohmtools-design add`, do not edit)
import { createVelocityTracker } from "@ui-sdk/core/gesture";
import { controlAt, opensKeyboard } from "./controls";
import { DURATION_OUT } from "./motion";

/** In px/ms: faster than this the finger throws the drawer. */
const THROWN = 0.5;
const HELD =
  "[type=range], [role=slider], [data-slot=slider-control], [data-no-swipe]";
/** Does a finger move or pick something in it itself? */
const holdsFinger = (target: Element) => {
  const control = controlAt(target);
  return (
    target.closest(HELD) !== null ||
    (control !== undefined && opensKeyboard(control))
  );
};

type Release = { pulled: number; height: number; speed: number };

/** Does a drawer that was let go leave? `speed` is in px/ms, downwards. */
export const leaves = ({ pulled, height, speed }: Release) =>
  pulled > 0 && (speed > THROWN || (speed >= 0 && pulled > height / 2));

/** How long the rest of the way takes, in ms */
export const exitDuration = (rest: number, speed: number) =>
  speed > 0
    ? Math.round(Math.min(DURATION_OUT, Math.max(120, rest / speed)))
    : DURATION_OUT;

type SwipeOptions = {
  may: () => boolean;
  /** `true`: it leaves. The way out starts where the finger was. */
  leave: () => boolean;
};

/**
 * One finger pulls a drawer down and out of the window, also by its content once that is scrolled to
 * its beginning. The style sheet reads `data-pulled`, `data-zoomed`, `--sheet-drag` (0 to 1) and `--sheet-exit`.
 */
export function swipeAway(drawer: HTMLElement, { may, leave }: SwipeOptions) {
  let start: { x: number; y: number } | undefined;
  let upright = false;
  let from: number | undefined;
  let pulled = 0;
  let scrollers: Element[] = [];
  const speed = createVelocityTracker();

  const letGo = () => {
    start = from = undefined;
    delete drawer.dataset.pulled;
    drawer.style.removeProperty("translate");
    drawer.style.removeProperty("--sheet-drag");
  };

  // The rest of a touch goes to what it began on, also once that has been taken out of the drawer.
  const goOnAlone = (event: TouchEvent) => {
    if (drawer.contains(event.currentTarget as Element)) return;
    if (event.type === "touchmove") pull(event);
    else if (event.type === "touchend") release(event);
    else cancel();
  };

  drawer.addEventListener(
    "touchstart",
    (event) => {
      if (from !== undefined) return letGo();
      const [finger] = event.touches;
      const target = event.target as Element;
      start = undefined;
      upright = false;
      // On a page made larger one finger moves the picture.
      const isZoomed = (window.visualViewport?.scale ?? 1) > 1;
      drawer.toggleAttribute("data-zoomed", isZoomed);
      if (event.touches.length > 1 || !finger || isZoomed) return;
      if (!may() || holdsFinger(target)) return;
      start = { x: finger.clientX, y: finger.clientY };
      scrollers = scrollersBetween(target, drawer);
      pulled = 0;
      speed.reset();
      for (const type of ["touchmove", "touchend", "touchcancel"] as const)
        target.addEventListener(type, goOnAlone as EventListener, {
          passive: false,
        });
    },
    { passive: true },
  );

  function pull(event: TouchEvent) {
    const finger = event.touches[0];
    if (!start || !finger) return;
    const { clientX: x, clientY: y } = finger;
    speed.add(event.timeStamp, y);
    if (from === undefined) {
      upright ||= Math.abs(y - start.y) >= Math.abs(x - start.x);
      if (!upright) return void (start = undefined);
      if (y <= start.y || scrollers.some((one) => one.scrollTop > 0)) {
        start = { x, y };
        return;
      }
      from = start.y;
      drawer.dataset.pulled = "";
    }
    // Without this on the first of them, the browser takes the gesture over.
    if (event.cancelable) event.preventDefault();
    pulled = Math.max(0, y - from);
    drawer.style.translate = `0 calc(${pulled}px - var(--lifted, 0px))`;
    drawer.style.setProperty(
      "--sheet-drag",
      String(pulled / drawer.offsetHeight),
    );
  }

  function release(event: TouchEvent) {
    if (from === undefined) return;
    const height = drawer.offsetHeight;
    const end = { pulled, height, speed: speed.velocity(event.timeStamp) };
    letGo();
    if (!leaves(end)) return;
    drawer.style.setProperty(
      "--sheet-exit",
      `${exitDuration(height - pulled, end.speed)}ms`,
    );
    if (!leave()) drawer.style.removeProperty("--sheet-exit");
  }
  const cancel = () => from !== undefined && letGo();

  drawer.addEventListener("touchmove", pull, { passive: false });
  drawer.addEventListener("touchend", release);
  drawer.addEventListener("touchcancel", cancel);
}

function scrollersBetween(target: Element, drawer: Element) {
  const found: Element[] = [];
  for (
    let one: Element | null = target;
    one;
    one = one === drawer ? null : one.parentElement
  )
    if (
      one.scrollHeight > one.clientHeight &&
      /auto|scroll/.test(getComputedStyle(one).overflowY)
    )
      found.push(one);
  return found;
}
