// ohmtools/design: solid/src/lib/ohmtools/opening.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createMemo } from "solid-js";
import { lastUsed, takesFocus, takesFocusBack } from "./last-used";

let openings = 0;
/** What the last ones were opened by, newest first */
let openers: readonly WeakRef<HTMLElement>[] = [];
const REMEMBERED = 8;

/** One time something is open, from the press to its closing, through every turn of the device */
export type Opening = {
  readonly order: number;
  readonly opener: () => HTMLElement | undefined;
};

/** What shows several things in turn returns the name of the one shown instead of `true`. */
export function createOpening(
  open: Accessor<boolean | string | undefined>,
): Accessor<Opening | undefined> {
  const shown = createMemo(() => open());
  return createMemo<Opening | undefined>((before) => {
    if (!shown()) return undefined;
    // Weakly: each closed panel would keep the one before it, whose arrow was used last.
    const used = lastUsed().map((one) => new WeakRef(one));
    const find = (refs: typeof used) =>
      refs
        .map((one) => one.deref())
        .find((one, i) => one && (i ? takesFocus(one) : takesFocusBack(one)));
    if (!before) {
      // What it was opened from may close with all that was used in there.
      const isInside = used[0]?.deref()?.closest("[data-popup], [data-cover]");
      const all = isInside ? [...used, ...openers] : used;
      openers = [...used.slice(0, 1), ...openers].slice(0, REMEMBERED);
      return { order: ++openings, opener: () => find(all) };
    }
    const switched = used.slice(0, 1);
    return {
      order: before.order,
      opener: () => find(switched) ?? before.opener(),
    };
  });
}
