// ohmtools/design: solid/src/components/ohmtools/popup-menu.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps, Dynamic } from "@solidjs/web";
import { late } from "~/lib/ohmtools/late";
import { LatePlace } from "./late-place";
import type { MenuProps } from "./popup-menu-parts";
import {
  createTrigger,
  type OpenState,
  type PopupTrigger,
} from "./popup-trigger";

type Parts = typeof import("./popup-menu-parts");
const parts = late(() => import("./popup-menu-parts"));

/** What can be done with something. Choosing an entry runs it and closes the menu. */
export function PopupMenu(
  props: OpenState & MenuProps & { trigger: PopupTrigger },
) {
  const { trigger, late } = createTrigger(props, "menu");
  return (
    <>
      {props.trigger(trigger)}
      <LatePlace>
        <Dynamic component={parts()?.Menu} {...props} {...late} />
      </LatePlace>
    </>
  );
}

export const PopupItem = (props: ComponentProps<Parts["PopupItem"]>) => (
  <Dynamic component={parts()?.PopupItem} {...props} />
);

/** Entries that belong together, under their label */
export const PopupGroup = (props: ComponentProps<Parts["PopupGroup"]>) => (
  <Dynamic component={parts()?.PopupGroup} {...props} />
);

export const PopupSeparator = () => (
  <Dynamic component={parts()?.PopupSeparator} />
);

/** One choice among `PopupOption`s: the picked one has a tick, and the menu opens at it. */
export const PopupChoice = (props: ComponentProps<Parts["PopupChoice"]>) => (
  <Dynamic component={parts()?.PopupChoice} {...props} />
);

export const PopupOption = (props: ComponentProps<Parts["PopupOption"]>) => (
  <Dynamic component={parts()?.PopupOption} {...props} />
);
