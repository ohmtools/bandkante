/** The way of a thumb begins and ends half a thumb inside its track. */
const INSET = 8;
/** Share of the device's width that is the whole way of a handle */
const WAY = 0.6;

const share = (value: number) => Math.min(1, Math.max(0, value));

/** 0 to 1, for a pointer at `at` px from the beginning of a track */
export const placeOn = (at: number, length: number) =>
  share((at - INSET) / (length - 2 * INSET));

/** Where a handle comes to from `start` after a pull of `by` px outwards */
export const placeAfterPull = (start: number, by: number, width: number) =>
  share(start + by / (WAY * width));

type Press = PointerEvent & { currentTarget: HTMLElement };

/** The first pointer on an element leads until it lets go, also beyond the element's edges. */
export function followPointer(options: {
  onPress: (event: Press) => void;
  onMove: (event: Press) => void;
}) {
  let leading = -1;
  return {
    /** The mouse selects nothing on its way: WebKit would drag that the next time, and not the element. */
    onMouseDown: (event: MouseEvent) => event.preventDefault(),
    onPointerDown(event: Press) {
      const { currentTarget: element, pointerId } = event;
      if (event.button !== 0) return;
      // WebKit captures a finger before it says so, and the next one has the same id.
      const isOther = pointerId !== leading;
      if (isOther && element.hasPointerCapture(leading)) return;
      leading = pointerId;
      element.setPointerCapture(pointerId);
      // What had the focus gives it up before the value changes, a field among them.
      element.focus({ preventScroll: true });
      options.onPress(event);
    },
    onPointerMove(event: Press) {
      if (event.pointerId !== leading) return;
      if (event.currentTarget.hasPointerCapture(leading)) options.onMove(event);
    },
  };
}
