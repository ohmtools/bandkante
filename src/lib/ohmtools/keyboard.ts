// ohmtools/design: solid/src/lib/ohmtools/keyboard.ts (copied by `ohmtools-design add`, do not edit)
import { opensKeyboard } from "./controls";

type Span = { top: number; bottom: number };

const GAP = 12;
const height = ({ top, bottom }: Span) => bottom - top;

/**
 * How far up, in px, what holds a field has to go.
 * @param seen what the browser leaves of the window
 * @param covered how much of the window lies below that, under the keyboard
 * @param descriptions the field's hint and its error
 */
export function liftAbove(
  seen: Span,
  covered: number,
  field: Span,
  descriptions: readonly Span[] = [],
): number {
  const all = {
    top: Math.min(field.top, ...descriptions.map(({ top }) => top)),
    bottom: Math.max(field.bottom, ...descriptions.map(({ bottom }) => bottom)),
  };
  const shown = [all, field].find((one) => height(one) + GAP <= height(seen));
  return shown
    ? Math.max(0, Math.min(covered, shown.bottom + GAP - seen.bottom))
    : 0;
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
    if (lifted && lifted.element !== element)
      lifted.element.style.translate = "";
    element.style.translate = by ? `0 -${by}px` : "";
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
    lift(
      holder,
      liftAbove(seen, covered, unlifted(field), descriptions.map(unlifted)),
    );
  };

  const soon = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(place);
  };
  const { signal } = stop;
  for (const type of ["resize", "scroll"])
    viewport.addEventListener(type, soon, { signal });
  for (const type of ["focusin", "focusout", "input", "scroll"])
    document.addEventListener(type, soon, { signal, capture: true });
  return () => {
    stop.abort();
    cancelAnimationFrame(frame);
    if (lifted) lift(lifted.element, 0);
  };
}
