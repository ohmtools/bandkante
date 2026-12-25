// ohmtools/design: solid/src/components/ui/toggle-group.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as TogglePrimitive from "@ui-sdk/solid/toggle";

import { cn } from "~/lib/utils";

type ToggleGroupProps<Value extends string> = Omit<
  ComponentProps<typeof TogglePrimitive.ToggleGroup<Value>>,
  "class" | "multiple"
> & {
  class?: string;
};

/** Small buttons of which any number is pressed; they wrap onto more lines */
const ToggleGroup = <Value extends string>(props: ToggleGroupProps<Value>) => (
  <TogglePrimitive.ToggleGroup<Value>
    {...props}
    multiple
    class={cn(
      "rounded-md flex w-fit flex-row flex-wrap items-center gap-2",
      props.class,
    )}
  />
);

type ToggleGroupItemProps = Omit<
  ComponentProps<typeof TogglePrimitive.Toggle>,
  "class"
> & {
  value: string;
  class?: string;
};

const ToggleGroupItem = (props: ToggleGroupItemProps) => (
  <TogglePrimitive.Toggle
    {...props}
    class={cn(
      "gap-1 rounded-md text-sm font-medium transition-[color,box-shadow] hover:text-foreground focus-visible:border-ring focus-visible:ring-ring/50 aria-pressed:bg-accent aria-pressed:hover:bg-accent [&_svg:not([class*='size-'])]:size-4 inline-flex max-w-full items-center justify-center outline-none hover:bg-muted focus-visible:ring-[3px] disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
      "border border-input bg-transparent shadow-xs",
      "min-h-8 min-w-8 px-2.5 py-1 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5",
      "shrink-0 focus:z-10 focus-visible:z-10",
      props.class,
    )}
  />
);

export {
  ToggleGroup,
  ToggleGroupItem,
  type ToggleGroupItemProps,
  type ToggleGroupProps,
};
