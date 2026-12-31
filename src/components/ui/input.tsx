// ohmtools/design: solid/src/components/ui/input.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as InputPrimitive from "@ui-sdk/solid/input";
import { createEffect, merge, untrack } from "solid-js";

import { cn } from "~/lib/utils";
import { TYPED_LOOK } from "~/components/ui/field-look";

type InputProps = Omit<ComponentProps<typeof InputPrimitive.Input>, "class"> & {
  class?: string;
};

// What stands in such a field is not always what it says as its value.
const REWORDED = /^(date|datetime-local|email|month|number|time|url|week)$/;

const Input = (props: InputProps) => {
  let input: HTMLInputElement | undefined;
  const isReworded = () => REWORDED.test(String(props.type));
  const held = () => (isReworded() ? props.value : undefined);
  const show = (value: string | undefined) => {
    if (input && value !== undefined && input.value !== value)
      input.value = value;
  };
  // Written back, that would take away the other parts of a half typed date, or a typed space in an address.
  // So what the app refuses stays until the field is left.
  createEffect(held, show);
  const leave = () => show(untrack(held));
  const listen = (one: HTMLInputElement) => {
    input = one;
    // Not `blur`: an app may take the value then.
    one.addEventListener("focusout", leave);
  };
  const own = merge(props, {
    get value() {
      return isReworded() ? undefined : props.value;
    },
    get ref() {
      return [listen, props.ref];
    },
  });
  return (
    <InputPrimitive.Input
      {...own}
      class={cn(
        TYPED_LOOK,
        "h-9 min-h-9 min-w-0 py-1 disabled:pointer-events-none",
        "file:mr-2 file:h-6.5 file:rounded-sm file:border file:border-transparent file:bg-secondary file:px-2 file:text-sm file:font-medium file:text-secondary-foreground",
        // WebKit gives these fields a minimum width of its own: they ran out of their column.
        "[&[type=date]]:appearance-none [&[type=time]]:appearance-none [&::-webkit-date-and-time-value]:m-0 [&::-webkit-date-and-time-value]:min-w-0 [&::-webkit-date-and-time-value]:text-start",
        props.class,
      )}
    />
  );
};

export { Input, type InputProps };
