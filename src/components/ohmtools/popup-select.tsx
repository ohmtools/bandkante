// ohmtools/design: solid/src/components/ohmtools/popup-select.tsx (copied by `ohmtools-design add`, do not edit)
import { Dynamic, type JSX } from "@solidjs/web";
import { ChevronDown } from "@lucide/solid";
import { createMemo } from "solid-js";
import { late } from "~/lib/ohmtools/late";
import { cn } from "~/lib/utils";
import { LatePlace } from "./late-place";
import { createTrigger } from "./popup-trigger";

const parts = late(() => import("./popup-select-parts"));

export type SelectOption = {
  value: string;
  /** A function for more than text: the field and the list each make their own. */
  label: string | (() => JSX.Element);
};

export type SelectProps = {
  /** The name of the list and, without `id`, of the field */
  title: string;
  /** For a `<label>` that names the field */
  id?: string;
  value: string | undefined;
  onValueChange: (value: string) => void;
  options: readonly SelectOption[];
  /** Shown while nothing is picked */
  placeholder?: string;
  disabled?: boolean;
  /** For the field: one line as wide as its surroundings, however long the value */
  class?: string;
};

const labelOf = ({ label }: SelectOption) =>
  typeof label === "string" ? label : label();

/** A field for one of several values. It never reports that nothing is picked. */
export function PopupSelect(props: SelectProps) {
  const { trigger, late } = createTrigger({}, "listbox");
  const picked = createMemo(() =>
    props.options.find(({ value }) => value === props.value),
  );
  return (
    <>
      <button
        type="button"
        role="combobox"
        id={props.id}
        aria-label={props.id === undefined ? props.title : undefined}
        disabled={props.disabled}
        data-placeholder={picked() ? undefined : ""}
        {...trigger}
        class={cn(
          "flex h-9 min-h-9 w-full min-w-0 items-center justify-between gap-1.5 rounded-md border border-input bg-transparent px-2.5 text-sm shadow-xs transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-placeholder:text-muted-foreground dark:bg-input/30 dark:hover:bg-input/50",
          props.class,
        )}
      >
        <span class="min-w-0 truncate">
          {picked() ? labelOf(picked()!) : props.placeholder}
        </span>
        <ChevronDown class="pointer-events-none size-4 shrink-0 text-muted-foreground" />
      </button>
      <LatePlace>
        <Dynamic
          component={parts()?.List}
          {...props}
          {...late}
          labelOf={labelOf}
        />
      </LatePlace>
    </>
  );
}
