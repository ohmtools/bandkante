// ohmtools/design: solid/src/components/ui/popover.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as PopoverPrimitive from "@ui-sdk/solid/popover";

import { cn } from "~/lib/utils";

/** Where it is and how it moves says `popup.css`. */
const Popover = PopoverPrimitive.Popover;
const PopoverTrigger = PopoverPrimitive.PopoverTrigger;
const PopoverContent = PopoverPrimitive.PopoverContent;

type PopoverTitleProps = Omit<
  ComponentProps<typeof PopoverPrimitive.PopoverTitle>,
  "class"
> & {
  class?: string;
};
/** Only a phone's drawer shows it. */
const PopoverTitle = (props: PopoverTitleProps) => (
  <PopoverPrimitive.PopoverTitle
    {...props}
    class={cn(
      "text-base font-semibold wrap-anywhere compact:sr-only",
      props.class,
    )}
  />
);

export { Popover, PopoverContent, PopoverTitle, PopoverTrigger };
