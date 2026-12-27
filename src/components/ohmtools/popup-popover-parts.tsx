// ohmtools/design: solid/src/components/ohmtools/popup-popover-parts.tsx (copied by `ohmtools-design add`, do not edit)
import { createEventListener } from "@solid-primitives/event-listener";
import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
  Loading,
  Show,
} from "solid-js";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "~/components/ui/popover";
import { controlAt } from "~/lib/ohmtools/controls";
import { lastInput, topmost } from "~/lib/ohmtools/last-used";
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

const edges = (anchor: Element | Point) =>
  anchor instanceof Element
    ? anchor.getBoundingClientRect()
    : { left: anchor.x, right: anchor.x + (anchor.width ?? 0) };

export function LatePopover(
  props: PopoverProps & LateTrigger & { hasTrigger: boolean },
) {
  const [trigger, setTrigger] = createSignal<HTMLElement>();
  /** As at a trigger: the click of the control it hangs at decides, also when the press takes the focus out. */
  const pressesAnchor = (event: Event | undefined) => {
    const isPress =
      event instanceof MouseEvent ||
      (event instanceof FocusEvent && lastInput() !== "keyboard");
    if (!isPress || !(props.anchor instanceof Element)) return false;
    const target =
      event.type === "focusout" ? event.relatedTarget : event.target;
    const pressed = controlAt(target);
    return pressed !== undefined && pressed === controlAt(props.anchor);
  };
  const popup = createPopup({
    place: "anchored",
    open: () => props.isOpen(),
    onOpenChange: (open, event) =>
      (open || !pressesAnchor(event)) && props.onOpenChange(open, event),
    anchor: () => (props.anchor instanceof Element ? props.anchor : trigger()),
  });
  // UI SDK decides at the opening whether a popover closes as Tab leads out of it: opened as a drawer it does not.
  const openedNarrow = createMemo<boolean | undefined>(
    (before) => popup.opening() && (before ?? popup.narrow()),
  );
  createEventListener(
    () => (openedNarrow() && !popup.narrow() ? document : undefined),
    "focusin",
    (event) => {
      const surface = popup.surface();
      if (
        lastInput() === "keyboard" &&
        surface === topmost() &&
        !surface?.contains(event.target as Node)
      )
        props.onOpenChange(false, event);
    },
  );
  const gap = () => (props.hasTrigger ? 4 : 8);
  const [missing, setMissing] = createSignal(0);
  /** UI SDK moves it only along its anchor: with room on neither side it would run over the window's edge. */
  function KeepInWindow() {
    createEffect(
      () => ({
        side: props.side,
        anchor: props.anchor ?? trigger(),
        around: gap() + (popup.content.collisionPadding ?? 0),
      }),
      ({ side, anchor, around }) => {
        const element = popup.surface();
        if (!anchor || !element || (side !== "left" && side !== "right")) {
          setMissing(0);
          return undefined;
        }
        const look = () => {
          const { left, right } = edges(anchor);
          const room = { left, right: window.innerWidth - right };
          const needed = element.offsetWidth + around;
          setMissing(
            needed > Math.max(room.left, room.right) ? needed - room[side] : 0,
          );
        };
        const sizes = new ResizeObserver(look);
        sizes.observe(element);
        window.addEventListener("resize", look);
        return () => {
          sizes.disconnect();
          window.removeEventListener("resize", look);
        };
      },
    );
    return null;
  }
  const staysOutside = () =>
    !props.hasTrigger && !popup.narrow() && lastInput() !== "keyboard";
  return (
    <Popover {...popup.root} modal={popup.narrow()}>
      <Show when={props.hasTrigger} fallback={props.renderTrigger({})}>
        <PopoverTrigger ref={setTrigger} render={props.renderTrigger} />
      </Show>
      <PopupPlace popup={popup}>
        <PopoverContent
          {...popup.content}
          anchor={props.anchor}
          align={props.align ?? "center"}
          side={props.side ?? "bottom"}
          sideOffset={gap() - missing()}
          initialFocus={staysOutside() ? "none" : () => popup.firstFocus()}
        >
          <KeepInWindow />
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
