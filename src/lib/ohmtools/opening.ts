// ohmtools/design: solid/src/lib/ohmtools/opening.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createMemo } from "solid-js";
import { lastUsed, takesFocus } from "./last-used";

let openings = 0;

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
    const used = lastUsed();
    if (!before)
      return { order: ++openings, opener: () => used.find(takesFocus) };
    const switched = used.slice(0, 1);
    return {
      order: before.order,
      opener: () => switched.find(takesFocus) ?? before.opener(),
    };
  });
}
