// ohmtools/design: solid/src/components/ui/input.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as InputPrimitive from "@ui-sdk/solid/input";

import { cn } from "~/lib/utils";
import { TYPED_LOOK } from "~/components/ui/field-look";

type InputProps = Omit<ComponentProps<typeof InputPrimitive.Input>, "class"> & {
  class?: string;
};

const Input = (props: InputProps) => (
  <InputPrimitive.Input
    {...props}
    class={cn(
      TYPED_LOOK,
      "h-9 min-h-9 min-w-0 py-1 disabled:pointer-events-none",
      // WebKit gives these fields a minimum width of its own: they ran out of their column.
      "[&[type=date]]:appearance-none [&[type=time]]:appearance-none [&::-webkit-date-and-time-value]:m-0 [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-start",
      props.class,
    )}
  />
);

export { Input, type InputProps };
