// ohmtools/design: shadcn/src/components/ohmtools/phone-drawer.tsx (copied by `ohmtools-design add`, do not edit)
import { useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { onePopupPerEsc } from "@/lib/ohmtools/page-focus";
import { useBack, type Opening } from "@/lib/ohmtools/use-back";

// Base UI's reasons for leaving without choosing anything.
const DISMISS = new Set([
  "swipe",
  "outside-press",
  "escape-key",
  "close-watcher",
  "focus-out",
  "close-press",
]);

export type Dismiss = "close" | "block" | (() => void);

type ChangeDetails = { reason: string; event: Event; cancel: () => void };

export function dismissible(
  dismiss: Dismiss,
  onOpenChange: (open: boolean) => void,
): (open: boolean, details: ChangeDetails) => void {
  return onePopupPerEsc((open, details) => {
    if (open || !DISMISS.has(details.reason)) onOpenChange(open);
    else if (dismiss === "block") details.cancel();
    else leave(dismiss, onOpenChange);
  });
}

export function leave(dismiss: Exclude<Dismiss, "block">, onOpenChange: (open: boolean) => void) {
  if (dismiss !== "close") dismiss();
  onOpenChange(false);
}

export function usePopupBack(
  open: boolean,
  dismiss: Dismiss,
  onOpenChange: (open: boolean) => void,
  opening?: Opening,
) {
  const back = dismiss === "block" ? undefined : () => leave(dismiss, onOpenChange);
  useBack(open, "popup", back, opening);
}

export function useOpenState(
  open?: boolean,
  onOpenChange?: (open: boolean) => void,
): [boolean, (open: boolean) => void] {
  const [own, setOwn] = useState(false);
  const shown = open ?? own;
  const setShown = (next: boolean) => {
    if (open === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  usePopupBack(shown, "close", setShown);
  return [shown, setShown];
}

export function PhoneDrawer({
  open,
  onOpenChange,
  dismiss,
  title,
  titleHidden = false,
  description,
  initialFocus,
  finalFocus,
  footer,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dismiss: Dismiss;
  title: ReactNode;
  titleHidden?: boolean;
  description?: ReactNode;
  initialFocus?: React.ComponentProps<typeof DrawerContent>["initialFocus"];
  finalFocus?: React.ComponentProps<typeof DrawerContent>["finalFocus"];
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <Drawer
      open={open}
      onOpenChange={dismissible(dismiss, onOpenChange)}
      showSwipeHandle={dismiss !== "block"}
    >
      <DrawerContent initialFocus={initialFocus ?? scroller} finalFocus={finalFocus}>
        <div
          ref={scroller}
          tabIndex={-1}
          className={cn(
            "relative flex flex-col gap-4 overflow-y-auto outline-none px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))]",
            className,
          )}
        >
          <div className={cn("flex flex-col gap-1", titleHidden && !description && "sr-only")}>
            <DrawerTitle className={cn("text-base font-semibold", titleHidden && "sr-only")}>
              {title}
            </DrawerTitle>
            {description && <DrawerDescription>{description}</DrawerDescription>}
          </div>
          {children}
          {footer && (
            <div className="flex flex-col-reverse gap-2 pt-2 *:data-[slot=button]:h-11 *:data-[slot=button]:w-full">
              {footer}
            </div>
          )}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
