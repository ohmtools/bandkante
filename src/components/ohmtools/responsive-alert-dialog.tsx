// ohmtools/design: shadcn/src/components/ohmtools/responsive-alert-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import type { ReactNode } from "react";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { PhoneDrawer, dismissible, usePopupBack } from "@/components/ohmtools/phone-drawer";
import { useStep } from "@/lib/ohmtools/steps";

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
  usePopupBack(open, dismiss, onOpenChange);

  if (narrow) {
    return (
      <PhoneDrawer
        open={open}
        onOpenChange={onOpenChange}
        dismiss={dismiss}
        title={title}
        description={description}
        footer={
          <>
            <Button
              variant="ghost"
              onClick={() => {
                onCancel?.();
                onOpenChange(false);
              }}
            >
              {cancel}
            </Button>
            <Button variant={variant} onClick={onAction}>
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
    <AlertDialog open={open} onOpenChange={dismissible(dismiss, onOpenChange)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description && <AlertDialogDescription>{description}</AlertDialogDescription>}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel>{cancel}</AlertDialogCancel>
          <Button variant={variant} onClick={onAction}>
            {action}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
