// ohmtools/design: solid/src/components/ohmtools/popup-menu-parts.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { createEffect, createSignal, Loading, Show } from "solid-js";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "~/components/ui/dropdown-menu";
import type { Opening } from "~/lib/ohmtools/opening";
import { cn } from "~/lib/utils";
import { scrollToPicked } from "./popup-focus";
import { DrawerTitle, LIST, PopupFrame, PopupPlace } from "./popup-frame";
import { createPopup } from "./popup-root";
import type { LateTrigger } from "./popup-trigger";

export type MenuProps = {
  /** The name, which a phone's drawer also shows */
  title: string;
  /** The drawer does not show the title. */
  titleHidden?: boolean;
  /** The edge of the trigger it keeps to. Default "start" */
  align?: "start" | "center" | "end";
  class?: string;
  /** `PopupItem`, `PopupGroup`, `PopupSeparator`, `PopupChoice` */
  children: JSX.Element;
};

export function Menu(props: MenuProps & LateTrigger) {
  const [trigger, setTrigger] = createSignal<HTMLElement>();
  const popup = createPopup({
    place: "anchored",
    open: () => props.isOpen(),
    onOpenChange: (open, event) => props.onOpenChange(open, event),
    anchor: trigger,
  });
  let focusedFor: Opening | undefined;
  // UI SDK gives the first focus to the menu or its first entry; the picked one gets it right after.
  const focusPickedOnce = (event: { currentTarget: HTMLElement }) => {
    if (focusedFor === popup.opening()) return;
    focusedFor = popup.opening();
    const menu = event.currentTarget;
    queueMicrotask(() => scrollToPicked(menu)?.focus({ preventScroll: true }));
  };
  // UI SDK leaves the focus outside if the menu opens by its state and not by a press on its own trigger.
  createEffect(popup.opening, (now) => {
    if (!now) return;
    const frame = requestAnimationFrame(() => {
      popup.takeFocus();
      const key = props.takeKey();
      if (key)
        popup
          .surface()
          ?.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
    });
    return () => cancelAnimationFrame(frame);
  });
  return (
    <DropdownMenu {...popup.root} modal={popup.narrow() || "pointer"}>
      <DropdownMenuTrigger ref={setTrigger} render={props.renderTrigger} />
      <PopupPlace popup={popup}>
        <DropdownMenuContent
          {...popup.content}
          onFocusIn={focusPickedOnce}
          aria-label={props.title}
          align={props.align ?? "start"}
          class="compact:min-w-[max(8rem,var(--anchor-width))]"
        >
          <PopupFrame popup={popup} list class={cn(LIST, props.class)}>
            <DrawerTitle hidden={props.titleHidden}>{props.title}</DrawerTitle>
            <div class="flex flex-col narrow:-mx-2">
              <Loading>{props.children}</Loading>
            </div>
          </PopupFrame>
        </DropdownMenuContent>
      </PopupPlace>
    </DropdownMenu>
  );
}

export function PopupItem(props: {
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  icon?: JSX.Element;
  children: JSX.Element;
}) {
  return (
    <DropdownMenuItem
      onSelect={() => props.onSelect()}
      destructive={props.destructive}
      disabled={props.disabled}
    >
      {props.icon}
      <span class="min-w-0 flex-1">{props.children}</span>
    </DropdownMenuItem>
  );
}

export function PopupGroup(props: { label: string; children: JSX.Element }) {
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel>{props.label}</DropdownMenuLabel>
      {props.children}
    </DropdownMenuGroup>
  );
}

export const PopupSeparator = () => <DropdownMenuSeparator />;

export function PopupChoice(props: {
  /** The group's label */
  label?: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
  children: JSX.Element;
}) {
  return (
    <DropdownMenuRadioGroup
      value={props.value ?? null}
      onValueChange={(value) => props.onValueChange(value)}
    >
      <Show when={props.label}>
        {(label) => <DropdownMenuLabel>{label()}</DropdownMenuLabel>}
      </Show>
      {props.children}
    </DropdownMenuRadioGroup>
  );
}

export function PopupOption(props: {
  value: string;
  disabled?: boolean;
  children: JSX.Element;
}) {
  return (
    <DropdownMenuRadioItem
      value={props.value}
      disabled={props.disabled}
      closeOnSelect
    >
      {props.children}
    </DropdownMenuRadioItem>
  );
}
