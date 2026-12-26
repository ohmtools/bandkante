// ohmtools/design: solid/src/components/ohmtools/popup-popover.tsx (copied by `ohmtools-design add`, do not edit)
import { Dynamic } from "@solidjs/web";
import { late } from "~/lib/ohmtools/late";
import { LatePlace } from "./late-place";
import type { PopoverProps } from "./popup-popover-parts";
import {
  createTrigger,
  type OpenState,
  type PopupTrigger,
} from "./popup-trigger";

const parts = late(() => import("./popup-popover-parts"));

/** Settings that count at once, or something to read. What is beside it stays usable, but on phones. */
export function PopupPopover(
  props: Omit<PopoverProps, "anchor"> &
    (
      | (OpenState & { trigger: PopupTrigger; anchor?: never })
      | (Required<OpenState> & {
          anchor: PopoverProps["anchor"];
          trigger?: never;
        })
    ),
) {
  const { trigger, late } = createTrigger(props, "dialog");
  return (
    <>
      {props.trigger?.(trigger)}
      <LatePlace>
        <Dynamic
          component={parts()?.LatePopover}
          {...props}
          {...late}
          hasTrigger={props.trigger !== undefined}
        />
      </LatePlace>
    </>
  );
}
