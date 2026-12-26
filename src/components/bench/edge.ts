import { makeEventListener } from "@solid-primitives/event-listener";

const EDGE = 28;

/** Would the browser take this for a swipe to the page before or after? */
export const beginsAtEdge = (
  touches: readonly { clientX: number }[],
  width: number,
) =>
  touches.length === 1 &&
  (touches[0].clientX <= EDGE || touches[0].clientX >= width - EDGE);

const isDragged = (target: Element | null): boolean =>
  target !== null &&
  (getComputedStyle(target).touchAction === "none" ||
    isDragged(target.parentElement));

/** A finger that drags something at the edge of the screen does not leave the page. Pointer events still come. */
export const keepSwipesOffHandles = () =>
  makeEventListener(
    document,
    "touchstart",
    (event) => {
      if (!beginsAtEdge([...event.touches], innerWidth)) return;
      if (isDragged(event.target as Element)) event.preventDefault();
    },
    { passive: false },
  );
