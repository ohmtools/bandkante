// ohmtools/design: shadcn/src/components/ui/dialog.tsx (copied by `ohmtools-design add`, do not edit)
import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { cn } from "@/lib/utils";
import { useScrim } from "@/lib/ohmtools/scrim";

import { Button } from "@/components/ui/button";
import { XIcon } from "lucide-react";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />;
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
  const scrim = useScrim();
  return (
    <DialogPrimitive.Backdrop
      forceRender={scrim !== undefined}
      data-slot="dialog-overlay"
      className={cn(
        // The last frame stays, here and in `DialogContent`, or the scrim springs back for a frame
        // before it goes.
        "data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 bg-black/40 dark:bg-black/70 duration-400 compact:duration-200 data-closed:fill-mode-forwards fixed inset-0 isolate z-50",
        scrim === "dimmed" && "bg-transparent dark:bg-transparent",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  showCloseButton = true,
  closeLabel = "Close",
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean;
  closeLabel?: string;
}) {
  return (
    <DialogPortal className="absolute inset-x-0 top-0 z-50">
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        className={cn(
          "popup-glass text-popover-foreground data-open:animate-in data-closed:animate-out data-closed:fade-out-0 data-open:fade-in-0 ring-foreground/30 grid grid-cols-[minmax(0,1fr)] gap-6 text-sm ring-1 duration-400 transition-none data-closed:fill-mode-forwards fixed z-50 outline-none",
          // Below `compact:` a sheet from the bottom edge. Apps never show it there: phones get a
          // drawer (`ResponsiveDialog`).
          "inset-x-0 bottom-0 max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-t-[10px] p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] data-open:slide-in-from-bottom-10 data-closed:slide-out-to-bottom-10",
          "compact:inset-x-auto compact:top-1/2 compact:bottom-auto compact:left-1/2 compact:w-full compact:max-w-[min(28rem,calc(100%-2rem))] compact:-translate-x-1/2 compact:-translate-y-1/2 compact:rounded-[10px] compact:p-6 compact:duration-200 compact:data-open:slide-in-from-bottom-0 compact:data-open:zoom-in-95 compact:data-closed:slide-out-to-bottom-0 compact:data-closed:zoom-out-95",
          className,
        )}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={<Button variant="ghost" className="absolute top-4 right-4" size="icon-sm" />}
          >
            <XIcon />
            <span className="sr-only">{closeLabel}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      // Room for the close button: a long title ran under it.
      className={cn("gap-2 flex flex-col pr-10", className)}
      {...props}
    />
  );
}

function DialogFooter({
  className,
  showCloseButton = false,
  closeLabel = "Close",
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean;
  closeLabel?: string;
}) {
  return (
    <div
      data-slot="dialog-footer"
      // `compact:`, not shadcn's `sm:`: a phone on its side gets the row, too.
      className={cn("gap-2 flex flex-col-reverse compact:flex-row compact:justify-end", className)}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close
          // At the bottom while the buttons stack: the column is reversed.
          className="order-first compact:order-none"
          render={<Button variant="outline" />}
        >
          {closeLabel}
        </DialogPrimitive.Close>
      )}
    </div>
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-base leading-none font-medium", className)}
      {...props}
    />
  );
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-muted-foreground *:[a]:hover:text-foreground text-sm *:[a]:underline *:[a]:underline-offset-3",
        className,
      )}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
};
