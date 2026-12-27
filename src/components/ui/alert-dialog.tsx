// ohmtools/design: solid/src/components/ui/alert-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as AlertDialogPrimitive from "@ui-sdk/solid/alert-dialog";

import { cn } from "~/lib/utils";

/** Where it is and how it moves says `popup.css`. */
const AlertDialog = AlertDialogPrimitive.AlertDialog;
const AlertDialogContent = AlertDialogPrimitive.AlertDialogContent;

const AlertDialogHeader = (props: ComponentProps<"div">) => (
  <div
    data-slot="alert-dialog-header"
    {...props}
    class={cn(
      "flex flex-col gap-1 compact:gap-1.5 compact:max-sm:items-center compact:max-sm:text-center",
      props.class,
    )}
  />
);

type AlertDialogTitleProps = Omit<
  ComponentProps<typeof AlertDialogPrimitive.AlertDialogTitle>,
  "class"
> & {
  class?: string;
};
const AlertDialogTitle = (props: AlertDialogTitleProps) => (
  <AlertDialogPrimitive.AlertDialogTitle
    {...props}
    class={cn(
      "text-base font-semibold wrap-anywhere compact:font-medium",
      props.class,
    )}
  />
);

type AlertDialogDescriptionProps = Omit<
  ComponentProps<typeof AlertDialogPrimitive.AlertDialogDescription>,
  "class"
> & {
  class?: string;
};
const AlertDialogDescription = (props: AlertDialogDescriptionProps) => (
  <AlertDialogPrimitive.AlertDialogDescription
    {...props}
    class={cn(
      "text-sm text-pretty wrap-anywhere text-muted-foreground",
      props.class,
    )}
  />
);

const AlertDialogFooter = (props: ComponentProps<"div">) => (
  <div
    data-slot="alert-dialog-footer"
    {...props}
    class={cn(
      "flex flex-col-reverse gap-2 pt-2 compact:pt-0 sm:flex-row sm:flex-wrap sm:justify-end narrow:*:min-h-11 pointer-coarse:*:min-h-11",
      props.class,
    )}
  />
);

export {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
};
