// ohmtools/design: solid/src/lib/ohmtools/keyboard.ts (copied by `ohmtools-design add`, do not edit)
import { opensKeyboard } from "./controls";

// The style sheet lifts it, so that a finger can pull a lifted drawer.
function lower(element: HTMLElement) {
  delete element.dataset.lifted;
  element.style.removeProperty("--lifted");
}

type Span = { top: number; bottom: number };

const GAP = 12;
const height = ({ top, bottom }: Span) => bottom - top;

/**
 * How far up, in px, what holds a field has to go.
 * @param seen what the browser leaves of the window
 * @param covered how much of the window lies below that, under the keyboard
 * @param descriptions the field's hint and its error
 * @param end where what scrolls them cuts them off
 */
export function liftAbove(
  seen: Span,
  covered: number,
  field: Span,
  descriptions: readonly Span[] = [],
  end = Infinity,
): number {
  const all = {
    top: Math.min(field.top, ...descriptions.map(({ top }) => top)),
    bottom: Math.max(field.bottom, ...descriptions.map(({ bottom }) => bottom)),
  };
  const shown = [all, field].find((one) => height(one) + GAP <= height(seen));
  if (!shown) return 0;
  const bottom = Math.min(shown.bottom + GAP, end);
  return Math.max(0, Math.min(covered, bottom - seen.bottom));
}

/**
 * Lifts the page, or the popup that holds the field, while the on-screen keyboard covers what is typed
 * in: Safari does not do it reliably on a page that never scrolls. `AppShell` calls it.
 */
export function keepFieldsAboveKeyboard(): () => void {
  const viewport = window.visualViewport;
  if (!viewport) return () => {};
  const stop = new AbortController();
  let lifted: { element: HTMLElement; by: number } | undefined;
  let frame = 0;

  const lift = (element: HTMLElement, by: number) => {
    if (lifted && lifted.element !== element) lower(lifted.element);
    if (by) {
      element.dataset.lifted = "";
      element.style.setProperty("--lifted", `${by}px`);
    } else lower(element);
    lifted = by ? { element, by } : undefined;
  };

  const place = () => {
    const field = document.activeElement;
    const zoomed = viewport.scale > 1;
    if (zoomed || !field || !opensKeyboard(field)) {
      if (lifted) lift(lifted.element, 0);
      return;
    }
    // Nothing moves what is in the top layer but itself.
    const holder =
      field.closest<HTMLElement>(":popover-open, :modal") ?? document.body;
    // It is measured where it comes to rest.
    if (holder.getAnimations().length > 0) return;
    const by = lifted?.element === holder ? lifted.by : 0;
    const unlifted = (element: Element): Span => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top: top + by, bottom: bottom + by };
    };
    const described = field.getAttribute("aria-describedby")?.match(/\S+/g);
    const descriptions = (described ?? []).flatMap(
      (id) => document.getElementById(id) ?? [],
    );
    const seen = {
      top: viewport.offsetTop,
      bottom: viewport.offsetTop + viewport.height,
    };
    const covered = document.documentElement.clientHeight - seen.bottom;
    const scroller = field.closest("[data-popup-scroller]");
    lift(
      holder,
      liftAbove(
        seen,
        covered,
        unlifted(field),
        descriptions.map(unlifted),
        scroller ? unlifted(scroller).bottom : undefined,
      ),
    );
  };

  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };
  const { signal } = stop;
  for (const type of ["resize", "scroll"])
    viewport.addEventListener(type, soon, { signal });
  for (const type of [
    "focusin",
    "focusout",
    "input",
    "scroll",
    "transitionend",
  ])
    document.addEventListener(type, soon, { signal, capture: true });
  return () => {
    stop.abort();
    cancelAnimationFrame(frame);
    if (lifted) lift(lifted.element, 0);
  };
}
