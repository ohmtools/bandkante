import { For } from "solid-js";

import { Subscripted } from "~/components/formula";
import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import type {
  OpenState,
  PopupTrigger,
} from "~/components/ohmtools/popup-trigger";

export type ChoiceOf<T> = {
  options: readonly T[];
  value: T;
  onValueChange: (value: T) => void;
  /** Here "U_CE" has a lowered index. */
  written: (option: T) => string;
};

/** A menu of values of which the present one has the tick */
export const ChoiceMenu = <T,>(
  props: OpenState & ChoiceOf<T> & { title: string; trigger: PopupTrigger },
) => (
  <PopupMenu
    title={props.title}
    open={props.open}
    onOpenChange={props.onOpenChange}
    trigger={props.trigger}
  >
    <PopupChoice
      value={String(props.value)}
      onValueChange={(chosen) =>
        props.onValueChange(
          props.options.find((option) => String(option) === chosen)!,
        )
      }
    >
      <For each={props.options} keyed={false}>
        {(option) => (
          <PopupOption value={String(option())}>
            <Subscripted text={props.written(option())} />
          </PopupOption>
        )}
      </For>
    </PopupChoice>
  </PopupMenu>
);
