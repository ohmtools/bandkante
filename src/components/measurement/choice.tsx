import { ChevronDown } from "@lucide/solid";
import { For } from "solid-js";

import { Subscripted } from "~/components/formula";
import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { Button } from "~/components/ui/button";

/** A button that says what is chosen and opens a menu with the others */
export function Choice(props: {
  title: string;
  /** Of the button, for screen readers */
  name: string;
  /** In their texts "U_CE" has a lowered index. */
  options: readonly { value: string; text: string }[];
  value: string;
  onValueChange: (value: string) => void;
  variant: "ghost" | "outline";
  class?: string;
}) {
  const present = () =>
    props.options.find(({ value }) => value === props.value)?.text ?? "";
  return (
    <PopupMenu
      title={props.title}
      align="start"
      trigger={(trigger) => (
        <Button
          {...trigger}
          aria-label={props.name}
          variant={props.variant}
          class={props.class}
        >
          <Subscripted text={present()} />
          <ChevronDown data-icon="inline-end" class="text-muted-foreground" />
        </Button>
      )}
    >
      <PopupChoice value={props.value} onValueChange={props.onValueChange}>
        <For each={props.options} keyed={false}>
          {(option) => (
            <PopupOption value={option().value}>
              <Subscripted text={option().text} />
            </PopupOption>
          )}
        </For>
      </PopupChoice>
    </PopupMenu>
  );
}
