// ohmtools/design: solid/src/components/ohmtools/late-place.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";

/**
 * Around a late part, from the start. Coming in between the buttons beside it, the part would move them, and a
 * moved button loses the focus.
 */
export const LatePlace = (props: { children: JSX.Element }) => (
  <span class="contents">{props.children}</span>
);
