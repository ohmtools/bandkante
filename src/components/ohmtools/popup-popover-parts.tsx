// ohmtools/design: solid/src/components/ohmtools/popup-popover-parts.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { createSignal, Loading, onSettled, Show } from "solid-js";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import { lastInput } from "~/lib/ohmtools/last-used";
import { cn } from "~/lib/utils";
import { PopupFrame, PopupPlace } from "./popup-frame";
import { createPopup } from "./popup-root";
import type { LateTrigger } from "./popup-trigger";

type Point = { x: number; y: number; width?: number; height?: number };

export type PopoverProps = {
  /** The name, which a phone's drawer also shows */
  title: string;
  /** The drawer does not show the title. */
  titleHidden?: boolean;
  /**
   * It hangs beside this instead of at a trigger, and leaves the focus where it is when a pointer
   * opened it.
   */
  anchor?: Element | Point | undefined;
  /** Default "center" */
  align?: "start" | "center" | "end";
  /** Where there is room; default "bottom" */
  side?: "top" | "right" | "bottom" | "left";
  class?: string;
  children: JSX.Element;
};

export function LatePopover(
  props: PopoverProps & LateTrigger & { hasTrigger: boolean },
) {
  const [trigger, setTrigger] = createSignal<HTMLElement>();
  // UI SDK gives no focus to what is open from the start, as after a press before this code was there.
  const [isThere, setThere] = createSignal(false);
  onSettled(() => void setThere(true));
  const popup = createPopup({
    place: "anchored",
    open: () => isThere() && props.isOpen(),
    onOpenChange: (open, event) => props.onOpenChange(open, event),
    anchor: () => (props.anchor instanceof Element ? props.anchor : trigger()),
  });
  const staysOutside = () =>
    !props.hasTrigger && !popup.narrow() && lastInput() !== "keyboard";
  return (
    <Popover {...popup.root} modal={popup.narrow()}>
      <Show when={props.hasTrigger}>
        <PopoverTrigger ref={setTrigger} render={props.renderTrigger} />
      </Show>
      <PopupPlace popup={popup}>
        <PopoverContent
          {...popup.content}
          anchor={props.anchor}
          align={props.align ?? "center"}
          side={props.side ?? "bottom"}
          sideOffset={props.hasTrigger ? 4 : 8}
          initialFocus={staysOutside() ? "none" : () => popup.firstFocus()}
        >
          <PopupFrame
            popup={popup}
            class={cn("flex flex-col gap-4 p-4 compact:w-72", props.class)}
          >
            <PopoverTitle class={props.titleHidden ? "sr-only" : ""}>
              {props.title}
            </PopoverTitle>
            <Loading>{props.children}</Loading>
          </PopupFrame>
        </PopoverContent>
      </PopupPlace>
    </Popover>
  );
}
