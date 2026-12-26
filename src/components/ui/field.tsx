// ohmtools/design: solid/src/components/ui/field.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as FieldPrimitive from "@ui-sdk/solid/field";

import { cn } from "~/lib/utils";

type FieldProps = Omit<ComponentProps<typeof FieldPrimitive.Field>, "class"> & {
  class?: string;
};

/** Ties its control to its label, hint and error, for screen readers and a press on the label */
const Field = (props: FieldProps) => (
  <FieldPrimitive.Field
    {...props}
    class={cn(
      "group/field gap-3 data-invalid:text-destructive flex w-full flex-col [&>.sr-only]:w-auto [&>:where(:not([popover],[data-presentation]))]:w-full",
      props.class,
    )}
  />
);

type FieldLabelProps = Omit<
  ComponentProps<typeof FieldPrimitive.FieldLabel>,
  "class"
> & {
  class?: string;
};

const FieldLabel = (props: FieldLabelProps) => (
  <FieldPrimitive.FieldLabel
    {...props}
    class={cn(
      "gap-2 text-sm leading-snug font-medium wrap-anywhere data-disabled:pointer-events-none data-disabled:opacity-50 flex w-fit items-center select-none",
      props.class,
    )}
  />
);

type FieldDescriptionProps = Omit<
  ComponentProps<typeof FieldPrimitive.FieldDescription>,
  "class"
> & {
  class?: string;
};

const FieldDescription = (props: FieldDescriptionProps) => (
  <FieldPrimitive.FieldDescription
    {...props}
    class={cn(
      "text-left text-sm text-muted-foreground leading-normal font-normal",
      "last:mt-0 nth-last-2:-mt-1",
      "[&>a]:underline [&>a]:underline-offset-4 [&>a:hover]:text-primary",
      props.class,
    )}
  />
);

type FieldErrorProps = Omit<
  ComponentProps<typeof FieldPrimitive.FieldError>,
  "class"
> & {
  class?: string;
};

/** Shows while the field is `invalid` */
const FieldError = (props: FieldErrorProps) => (
  <FieldPrimitive.FieldError
    {...props}
    class={cn("text-sm text-destructive font-normal empty:hidden", props.class)}
  />
);

export {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  type FieldDescriptionProps,
  type FieldErrorProps,
  type FieldLabelProps,
  type FieldProps,
};
