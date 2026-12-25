// ohmtools/design: solid/src/components/ui/input.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as InputPrimitive from "@ui-sdk/solid/input";

import { cn } from "~/lib/utils";

type InputProps = Omit<ComponentProps<typeof InputPrimitive.Input>, "class"> & {
  class?: string;
};

const Input = (props: InputProps) => (
  <InputPrimitive.Input
    {...props}
    class={cn(
      "h-9 min-h-9 rounded-md border border-input bg-transparent px-2.5 py-1 text-base shadow-xs transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 md:text-sm short:pointer-coarse:text-base dark:bg-input/30 dark:aria-invalid:ring-destructive/40 w-full min-w-0 outline-none placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50",
      // WebKit gives these fields a minimum width of its own: they ran out of their column.
      "[&[type=date]]:appearance-none [&[type=time]]:appearance-none [&::-webkit-date-and-time-value]:m-0 [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-start",
      props.class,
    )}
  />
);

export { Input, type InputProps };
