// ohmtools/design: shadcn/src/components/ohmtools/responsive-alert-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { useRef, type ReactNode } from "react";
import {
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { PhoneDrawer, dismissible, leave, usePopupBack } from "@/components/ohmtools/phone-drawer";
import { focusAfter, focusInSight } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, useOpening, usePopupOpen } from "@/lib/ohmtools/use-back";

export function ResponsiveAlertDialog({
  open,
  onOpenChange,
  title,
  description,
  action,
  onAction,
  destructive = false,
  cancel,
  onCancel,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  action: ReactNode;
  onAction: () => void;
  destructive?: boolean;
  cancel: ReactNode;
  onCancel?: () => void;
  children?: ReactNode;
}) {
  const narrow = useStep() === "narrow";
  const dismiss = () => onCancel?.();
  const variant = destructive ? "destructive" : "default";
  const opening = useOpening(open);
  const inTurn = useInTurn(open, opening, narrow);
  const finalFocus = focusAfter(opening);
  const popup = useRef<HTMLDivElement>(null);
  usePopupBack(open, dismiss, onOpenChange, opening);
  usePopupOpen(open, opening);
  const actOnce = () => {
    if (open) onAction();
  };

  if (!inTurn) return null;
  if (narrow) {
    return (
      <PhoneDrawer
        open={open}
        onOpenChange={onOpenChange}
        dismiss={dismiss}
        title={title}
        description={description}
        finalFocus={finalFocus}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                if (open) leave(dismiss, onOpenChange);
              }}
            >
              {cancel}
            </Button>
            <Button variant={variant} onClick={actOnce}>
              {action}
            </Button>
          </>
        }
      >
        {children}
      </PhoneDrawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={dismissible(dismiss, onOpenChange)}>
      <AlertDialogContent
        ref={popup}
        role="alertdialog"
        initialFocus={(openedBy) => focusInSight(popup.current, openedBy)}
        finalFocus={finalFocus}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          <Button variant={variant} onClick={actOnce}>
            {action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </Dialog>
  );
}
