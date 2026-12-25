// ohmtools/design: solid/src/components/ohmtools/popup-select-parts.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, For } from "solid-js";
import * as SelectPrimitive from "@ui-sdk/solid/select";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectList,
} from "~/components/ui/select";
import { scrollToPicked } from "./popup-focus";
import { DrawerTitle, LIST, PopupFrame, PopupPlace } from "./popup-frame";
import { createPopup } from "./popup-root";
import type { SelectOption, SelectProps } from "./popup-select";
import type { LateTrigger } from "./popup-trigger";

export function List(
  props: SelectProps &
    LateTrigger & { labelOf: (option: SelectOption) => JSX.Element },
) {
  const [trigger, setTrigger] = createSignal<HTMLElement>();
  const popup = createPopup({
    place: "anchored",
    open: () => trigger() !== undefined && props.isOpen(),
    onOpenChange: (open, event) => props.onOpenChange(open, event),
    anchor: trigger,
  });
  // Typing on the closed field finds an entry by these.
  const items = createMemo(() =>
    props.options.map(({ value, label }) => ({
      value,
      label: typeof label === "string" ? label : value,
    })),
  );
  let list: HTMLElement | undefined;
  return (
    <Select
      {...popup.root}
      modal={popup.narrow() || "pointer"}
      items={items()}
      value={props.value ?? null}
      onValueChange={(value) => value !== null && props.onValueChange(value)}
      disabled={props.disabled}
    >
      <SelectPrimitive.SelectTrigger
        ref={setTrigger}
        id={props.id}
        aria-label={props.id === undefined ? props.title : undefined}
        render={props.renderTrigger}
      />
      <PopupPlace popup={popup}>
        <SelectContent
          {...popup.content}
          align="start"
          sideOffset={4}
          initialFocus={() => list && scrollToPicked(list)}
          class="compact:min-w-[max(9rem,var(--anchor-width))]"
        >
          <PopupFrame popup={popup} list class={LIST}>
            <DrawerTitle>{props.title}</DrawerTitle>
            <SelectList
              ref={(element) => (list = element)}
              aria-label={props.title}
              class="flex flex-col narrow:-mx-2"
            >
              <For each={props.options} keyed={(option) => option.value}>
                {(option) => (
                  <SelectItem value={option().value}>
                    {props.labelOf(option())}
                  </SelectItem>
                )}
              </For>
            </SelectList>
          </PopupFrame>
        </SelectContent>
      </PopupPlace>
    </Select>
  );
}
