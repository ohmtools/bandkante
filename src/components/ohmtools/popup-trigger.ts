// ohmtools/design: solid/src/components/ohmtools/popup-trigger.ts (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps, JSX } from "@solidjs/web";
import { type Accessor, createEffect, createSignal, merge } from "solid-js";

/** Gets what makes a control the trigger, to spread on it: `(trigger) => <Button {...trigger}>…</Button>` */
export type PopupTrigger = (trigger: ComponentProps<"button">) => JSX.Element;

/** The state an app may hold itself: with `open` it does, without it the popup holds its own. */
export type OpenState = {
  open?: boolean | undefined;
  onOpenChange?: ((open: boolean, event?: Event) => void) | undefined;
};

/** What a popup's late part gets instead of `OpenState` and `trigger` */
export type LateTrigger = {
  /** Only once `renderTrigger` was called: UI SDK takes on what is open already without an update and the focus. */
  isOpen: Accessor<boolean>;
  onOpenChange: (open: boolean, event?: Event) => void;
  /** Hands over what UI SDK makes of the trigger; called without one, too */
  renderTrigger: PopupTrigger;
  /** The arrow key an opening before the popup's code was there stands for, once */
  takeKey: () => string | undefined;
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
  let key: string | undefined;
  const early: ComponentProps<"button"> = {
    "aria-haspopup": kind,
    get "aria-expanded"() {
      return isOpen() ? "true" : "false";
    },
    onClick: (event) => {
      // Enter and Space lead to the first entry.
      key = event.detail === 0 ? "ArrowDown" : undefined;
      onOpenChange(!isOpen(), event);
    },
    onKeyDown: (event) => {
      if (kind === "dialog" || !/^Arrow(Up|Down)$/.test(event.key)) return;
      event.preventDefault();
      if (isOpen()) return;
      key = event.key;
      onOpenChange(true, event);
    },
  };
  const [current, setCurrent] = createSignal(early, { ownedWrite: true });
  const [isReal, setIsReal] = createSignal(false);
  createEffect(
    () => current() !== early,
    // The attributes of this flush come first.
    (isThere) => void (isThere && queueMicrotask(() => setIsReal(true))),
  );
  const late: LateTrigger = {
    isOpen: () => isReal() && isOpen(),
    onOpenChange,
    renderTrigger: (trigger) => {
      setCurrent(() => trigger);
      return undefined;
    },
    takeKey: () => {
      const taken = key;
      key = undefined;
      return taken;
    },
  };
  const trigger = merge(() => current());
  return { trigger, late };
}
