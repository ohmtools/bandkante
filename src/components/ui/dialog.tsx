// ohmtools/design: solid/src/components/ui/dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps } from "@solidjs/web";
import * as DialogPrimitive from "@ui-sdk/solid/dialog";

import { cn } from "~/lib/utils";

/** Where it is and how it moves says `popup.css`. */
const Dialog = DialogPrimitive.Dialog;
const DialogContent = DialogPrimitive.DialogContent;

const DialogHeader = (props: ComponentProps<"div">) => (
  <div
    data-slot="dialog-header"
    {...props}
    class={cn("flex min-w-0 flex-col gap-1 compact:gap-2", props.class)}
  />
);

type DialogTitleProps = Omit<
  ComponentProps<typeof DialogPrimitive.DialogTitle>,
  "class"
> & {
  class?: string;
};
const DialogTitle = (props: DialogTitleProps) => (
  <DialogPrimitive.DialogTitle
    {...props}
    class={cn(
      "text-base font-semibold wrap-anywhere compact:leading-none compact:font-medium",
      props.class,
    )}
  />
);

type DialogDescriptionProps = Omit<
  ComponentProps<typeof DialogPrimitive.DialogDescription>,
  "class"
> & {
  class?: string;
};
const DialogDescription = (props: DialogDescriptionProps) => (
  <DialogPrimitive.DialogDescription
    {...props}
    class={cn("text-sm text-muted-foreground", props.class)}
  />
);

/** The buttons, the main one last: on phones it is on top */
const DialogFooter = (props: ComponentProps<"div">) => (
  <div
    data-slot="dialog-footer"
    {...props}
    class={cn(
      "flex flex-col-reverse gap-2 pt-2 empty:hidden compact:flex-row compact:flex-wrap compact:justify-end compact:pt-0 narrow:*:min-h-11",
      props.class,
    )}
  />
);

export {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
};
