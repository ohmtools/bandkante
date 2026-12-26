// ohmtools/design: solid/src/components/ohmtools/popup-trigger.ts (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps, JSX } from "@solidjs/web";
import { type Accessor, createSignal, merge } from "solid-js";

/** Gets what makes a control the trigger, to spread on it: `(trigger) => <Button {...trigger}>…</Button>` */
export type PopupTrigger = (trigger: ComponentProps<"button">) => JSX.Element;

/** The state an app may hold itself: with `open` it does, without it the popup holds its own. */
export type OpenState = {
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean, event?: Event) => void) | undefined;
};

/** What a popup's late part gets instead of `OpenState` and `trigger` */
export type LateTrigger = {
  isOpen: Accessor<boolean>;
  onOpenChange: (open: boolean, event?: Event) => void;
  /** Hands over what UI SDK makes of the trigger */
  renderTrigger: PopupTrigger;
};

/**
 * The state of a popup and its trigger, which stands from the start and becomes a real one with the popup's
 * code. A press before that counts.
 */
export function createTrigger(
  props: OpenState,
  kind: "menu" | "dialog" | "listbox",
) {
  const [own, setOwn] = createSignal(false);
  const isOpen = () => props.open ?? own();
  const onOpenChange = (open: boolean, event?: Event) => {
    setOwn(open);
    props.onOpenChange?.(open, event);
  };
  const [real, setReal] = createSignal<ComponentProps<"button">>(
    {
      "aria-haspopup": kind,
      get "aria-expanded"() {
        return isOpen() ? "true" : "false";
      },
      onClick: (event) => onOpenChange(!isOpen(), event),
    },
    { ownedWrite: true },
  );
  const late: LateTrigger = {
    isOpen,
    onOpenChange,
    renderTrigger: (trigger) => {
      setReal(() => trigger);
      return undefined;
    },
  };
  const trigger = merge(() => real());
  return { trigger, late };
}
