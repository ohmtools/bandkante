// ohmtools/design: solid/src/components/ui/select.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps, JSX } from "@solidjs/web";
import { Check } from "@lucide/solid";
import * as SelectPrimitive from "@ui-sdk/solid/select";
import { omit } from "solid-js";

import { cn } from "~/lib/utils";
import { entryClass } from "~/components/ui/dropdown-menu";

/** Where the list is and how it moves says `popup.css`. */
const Select = SelectPrimitive.Select;
const SelectContent = SelectPrimitive.SelectContent;
const SelectList = SelectPrimitive.SelectList;

type SelectItemProps = Omit<
  ComponentProps<typeof SelectPrimitive.SelectItem>,
  "class" | "children"
> & {
  class?: string;
  children?: JSX.Element;
};
const SelectItem = (props: SelectItemProps) => {
  const rest = omit(props, "children");
  return (
    <SelectPrimitive.SelectItem
      {...rest}
      class={cn(
        entryClass,
        "pr-8 focus:bg-foreground/10 narrow:pr-2 narrow:pl-8",
        props.class,
      )}
    >
      <span class="min-w-0 flex-1">{props.children}</span>
      <SelectPrimitive.SelectItemIndicator class="absolute right-2 narrow:right-auto narrow:left-2">
        <Check />
      </SelectPrimitive.SelectItemIndicator>
    </SelectPrimitive.SelectItem>
  );
};

export { Select, SelectContent, SelectItem, SelectList };
