// ohmtools/design: solid/src/components/ui/input.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as InputPrimitive from "@ui-sdk/solid/input";
import { createEffect, merge } from "solid-js";

import { cn } from "~/lib/utils";
import { TYPED_LOOK } from "~/components/ui/field-look";

type InputProps = Omit<ComponentProps<typeof InputPrimitive.Input>, "class"> & {
  class?: string;
};

const PARTED = /^(date|datetime-local|month|time|week)$/;

const Input = (props: InputProps) => {
  let input: HTMLInputElement | undefined;
  const isParted = () => PARTED.test(String(props.type));
  // Half typed such a field says `""`, and with that written back it would lose its other parts.
  createEffect(
    () => (isParted() ? props.value : undefined),
    (value) => {
      if (input && value !== undefined && input.value !== value)
        input.value = value;
    },
  );
  const own = merge(props, {
    get value() {
      return isParted() ? undefined : props.value;
    },
    get ref() {
      return [(one: HTMLInputElement) => void (input = one), props.ref];
    },
  });
  return (
    <InputPrimitive.Input
      {...own}
      class={cn(
        TYPED_LOOK,
        "h-9 min-h-9 min-w-0 py-1 disabled:pointer-events-none",
        // WebKit gives these fields a minimum width of its own: they ran out of their column.
        "[&[type=date]]:appearance-none [&[type=time]]:appearance-none [&::-webkit-date-and-time-value]:m-0 [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-start",
        props.class,
      )}
    />
  );
};

export { Input, type InputProps };
