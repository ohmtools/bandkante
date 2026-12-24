// ohmtools/design: shadcn/src/components/ohmtools/phone-drawer.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffectEvent, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import {
  bringIntoSight,
  focusTakenAway,
  onePopupPerEsc,
  returnFocus,
  unlessFocused,
} from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useBack, useOpening, type Opening } from "@/lib/ohmtools/use-back";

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

// Base UI's `actionsRef`.
export type PopupActions = { unmount: () => void; close: () => void };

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
): [boolean, (open: boolean) => void, Opening] {
  const [own, setOwn] = useState(false);
  const shown = open ?? own;
  const setShown = (next: boolean) => {
    if (open === undefined) setOwn(next);
    onOpenChange?.(next);
  };
  const opening = useOpening(shown);
  usePopupBack(shown, "close", setShown, opening);
  return [shown, setShown, opening];
}

export const triggerOf = (id: string) => document.querySelector(`[data-trigger="${id}"]`);

// The turned phone shows less of what the popup hangs on: its trigger may lie out of sight.
export function useTriggerInSight(
  placed: boolean,
  { turned }: Opening,
  findTrigger: () => Element | null,
) {
  const step = useStep();
  const show = useEffectEvent(() => {
    const trigger = turned && findTrigger();
    if (trigger) bringIntoSight(trigger);
  });
  useLayoutEffect(() => {
    if (placed) show();
  }, [placed, step]);
}

// A turn builds the trigger anew. While its popup is open, the focus is that one's.
export function useTriggerFocus(id: string, narrow: boolean, shown: boolean) {
  const keepFocus = useEffectEvent(() => {
    const trigger = focusTakenAway();
    if (!shown && trigger?.getAttribute("data-trigger") === id) returnFocus([trigger]);
  });
  useLayoutEffect(() => keepFocus(), [narrow]);
}

type DrawerParts = {
  title: ReactNode;
  titleHidden?: boolean;
  description?: ReactNode;
  initialFocus?: React.ComponentProps<typeof DrawerContent>["initialFocus"];
  finalFocus?: React.ComponentProps<typeof DrawerContent>["finalFocus"];
  footer?: ReactNode;
  className?: string;
  children?: ReactNode;
};

export function PhoneDrawer({
  open,
  onOpenChange,
  dismiss,
  ...parts
}: DrawerParts & {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  dismiss: Dismiss;
}) {
  return (
    <Drawer
      open={open}
      onOpenChange={dismissible(dismiss, onOpenChange)}
      showSwipeHandle={dismiss !== "block"}
    >
      <PhoneDrawerContent {...parts} />
    </Drawer>
  );
}

export function PhoneDrawerContent({
  title,
  titleHidden = false,
  description,
  initialFocus,
  finalFocus,
  footer,
  className,
  children,
}: DrawerParts) {
  const scroller = useRef<HTMLDivElement>(null);
  return (
    <DrawerContent
      initialFocus={unlessFocused(scroller, initialFocus ?? scroller)}
      finalFocus={finalFocus}
    >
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
  );
}
