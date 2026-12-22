// ohmtools/design: shadcn/src/components/ohmtools/responsive-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { usePageSlot } from "@/components/ohmtools/app-shell";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { PhoneDrawer, dismissible, leave, usePopupBack } from "@/components/ohmtools/phone-drawer";
import { bottomBar } from "@/lib/ohmtools/bottom-bar-height";
import { slideIn } from "@/lib/ohmtools/motion";
import { focusAfter, focusInSight, goesBack } from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, useOpening } from "@/lib/ohmtools/use-back";

export function ResponsiveDialog({
  open,
  onOpenChange,
  onCancel,
  title,
  description,
  footer,
  page = false,
  closeLabel = "Close",
  backLabel = "Back",
  initialFocus,
  className,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCancel?: () => void;
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  page?: boolean;
  closeLabel?: string;
  backLabel?: string;
  initialFocus?: React.ComponentProps<typeof DialogContent>["initialFocus"];
  className?: string;
  children?: ReactNode;
}) {
  const narrow = useStep() === "narrow";
  const paged = narrow && page;
  const dismiss = onCancel ?? "block";
  const cancel = onCancel && (() => leave(onCancel, onOpenChange));
  const opening = useOpening(open);
  const inTurn = useInTurn(open, opening, narrow);
  const slot = usePageSlot(open && paged, cancel, opening);
  usePopupBack(open && !paged, dismiss, onOpenChange, opening);
  const popup = useRef<HTMLDivElement>(null);

  if (paged && slot) {
    if (!open) return null;
    return createPortal(
      <DialogPage
        title={title}
        description={description}
        footer={footer}
        onCancel={cancel}
        backLabel={backLabel}
        className={className}
      >
        {children}
      </DialogPage>,
      slot,
    );
  }
  if (!inTurn) return null;
  if (narrow) {
    return (
      <PhoneDrawer
        open={open}
        onOpenChange={onOpenChange}
        dismiss={dismiss}
        title={title}
        description={description}
        initialFocus={initialFocus}
        footer={footer}
        className={className}
      >
        {children}
      </PhoneDrawer>
    );
  }
  return (
    <Dialog open={open} onOpenChange={dismissible(dismiss, onOpenChange)}>
      <DialogContent
        showCloseButton={onCancel !== undefined}
        ref={popup}
        closeLabel={closeLabel}
        initialFocus={initialFocus ?? ((openedBy) => focusInSight(popup.current, openedBy))}
        finalFocus={focusAfter(opening)}
        className={cn("max-h-[calc(100dvh-1.5rem)] overflow-y-auto", className)}
      >
        <DialogHeader className={cn(onCancel === undefined && "pr-0")}>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}

function DialogPage({
  title,
  description,
  footer,
  onCancel,
  backLabel,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  onCancel?: () => void;
  backLabel: string;
  className?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    slideIn(element, 1, { distance: 48 });
    if (!scroller.current) return;
    scroller.current.tabIndex = -1;
    scroller.current.focus({ preventScroll: true });
  }, []);
  useEffect(() => {
    if (!onCancel) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!ref.current || !goesBack(event, ref.current)) return;
      event.preventDefault();
      onCancel();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div
      ref={ref}
      role="dialog"
      aria-modal
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      tabIndex={-1}
      className="absolute inset-0 z-10 flex flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] outline-none"
    >
      <PanelHeader
        title={<span id={titleId}>{title}</span>}
        onBack={onCancel}
        backLabel={backLabel}
      />
      <div
        ref={scroller}
        // Tab reaches a scroller without controls, but not one with a `tabindex` of -1.
        onBlur={({ target, currentTarget }) => {
          if (target === currentTarget && document.hasFocus()) target.removeAttribute("tabindex");
        }}
        className={cn(
          "relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 pb-4 [&[tabindex]]:outline-none",
          className,
        )}
      >
        {description && (
          <p id={descriptionId} className="text-sm text-muted-foreground">
            {description}
          </p>
        )}
        {children}
      </div>
      {footer && (
        <div
          ref={bottomBar}
          className="flex shrink-0 flex-col-reverse gap-2 border-t px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] *:data-[slot=button]:h-11 *:data-[slot=button]:w-full"
        >
          {footer}
        </div>
      )}
    </div>
  );
}
