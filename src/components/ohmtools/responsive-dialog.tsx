// ohmtools/design: shadcn/src/components/ohmtools/responsive-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Drawer } from "@/components/ui/drawer";
import { usePageSlot } from "@/components/ohmtools/app-shell";
import { Kept, KeptHere, useKept } from "@/components/ohmtools/kept";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import {
  PhoneDrawerContent,
  dismissible,
  leave,
  usePopupBack,
} from "@/components/ohmtools/phone-drawer";
import { bottomBar } from "@/lib/ohmtools/bottom-bar-height";
import { slideIn } from "@/lib/ohmtools/motion";
import {
  firstTabbable,
  focusAfter,
  focusInSight,
  goesBack,
  unlessFocused,
} from "@/lib/ohmtools/page-focus";
import { useStep } from "@/lib/ohmtools/steps";
import { useInTurn, useOpening, useOverPopup, usePopupOpen } from "@/lib/ohmtools/use-back";

export function ResponsiveDialog({
  open: asked,
  onOpenChange,
  onCancel,
  title,
  description,
  footer,
  page: long = false,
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
  initialFocus?: InitialFocus;
  className?: string;
  children?: ReactNode;
}) {
  const narrow = useStep() === "narrow";
  const opening = useOpening(asked);
  const { known, over } = useOverPopup(asked, opening);
  const open = asked && (known || !long);
  // The shell's page would lie under the popup's drawer.
  const page = long && !over;
  const paged = narrow && page;
  const dismiss = onCancel ?? "block";
  const cancel = onCancel && (() => leave(onCancel, onOpenChange));
  const slot = usePageSlot(open && paged, cancel, opening);
  const onPage = paged && slot !== null;
  const inTurn = useInTurn(open && !onPage, opening, narrow);
  usePopupBack(open && !paged, dismiss, onOpenChange, opening);
  usePopupOpen(open && !page, opening);
  const popup = useRef<HTMLDivElement>(null);
  const keep = useKept(open);
  const place = <KeptHere keep={keep} />;
  const kept = (
    <Kept
      keep={keep}
      frame={`${narrow} ${inTurn}`}
      scrim={onPage || (narrow && !page) ? undefined : "dimmed"}
    >
      {children}
    </Kept>
  );

  return (
    <>
      <Drawer
        // Its popup goes with the turn: Base UI would never finish closing it.
        key={String(onPage)}
        open={open && !onPage}
        onOpenChange={dismissible(dismiss, onOpenChange)}
        showSwipeHandle={dismiss !== "block"}
      >
        {!onPage &&
          inTurn &&
          (narrow ? (
            <PhoneDrawerContent
              title={title}
              description={description}
              initialFocus={initialFocus}
              finalFocus={focusAfter(opening)}
              footer={footer}
              className={className}
            >
              {place}
            </PhoneDrawerContent>
          ) : (
            <DialogContent
              showCloseButton={false}
              ref={popup}
              initialFocus={unlessFocused(
                popup,
                initialFocus ??
                  ((openedBy) => focusInSight(popup.current, opening.turned ? "touch" : openedBy)),
              )}
              finalFocus={focusAfter(opening)}
              onScroll={({ target, currentTarget }) => {
                if (target === currentTarget)
                  currentTarget.toggleAttribute("data-scrolled", currentTarget.scrollTop > 0);
              }}
              className={cn("max-h-[calc(100dvh-1.5rem)] overflow-y-auto", className)}
            >
              <DialogHeader className={cn(onCancel === undefined && "pr-0")}>
                <DialogTitle>{title}</DialogTitle>
                {description && <DialogDescription>{description}</DialogDescription>}
              </DialogHeader>
              {place}
              {footer && <DialogFooter>{footer}</DialogFooter>}
              {onCancel && <CornerClose label={closeLabel} />}
            </DialogContent>
          ))}
        {!page && kept}
      </Drawer>
      {open &&
        onPage &&
        createPortal(
          <DialogPage
            title={title}
            description={description}
            footer={footer}
            onCancel={cancel}
            backLabel={backLabel}
            initialFocus={initialFocus}
            className={className}
          >
            {place}
          </DialogPage>,
          slot,
        )}
      {/* On a page a drawer inside it would take the closed one above for one it lies on. */}
      {page && kept}
    </>
  );
}

// In the popup's corner whatever its layout and padding are, last for the Tab key, and there while
// the popup scrolls: `sticky` stops at the padding, which each level hands on to go back by it.
function CornerClose({ label }: { label: string }) {
  return (
    <div className="pointer-events-none absolute inset-x-0 top-0 h-0 pt-[inherit]">
      {/* The margin lets it leave the wrapper, which has no height. */}
      <div className="sticky top-0 -mb-[99999px] h-0 pt-[inherit]">
        <div className="absolute inset-x-0 bottom-full h-0 pt-[inherit]">
          <DialogClose
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                className="pointer-events-auto absolute top-4 right-4 in-data-scrolled:backdrop-blur-md"
              />
            }
          >
            <X />
            <span className="sr-only">{label}</span>
          </DialogClose>
        </div>
      </div>
    </div>
  );
}

type InitialFocus = React.ComponentProps<typeof DialogContent>["initialFocus"];

function DialogPage({
  title,
  description,
  footer,
  onCancel,
  backLabel,
  initialFocus,
  className,
  children,
}: {
  title: ReactNode;
  description?: ReactNode;
  footer?: ReactNode;
  onCancel?: () => void;
  backLabel: string;
  initialFocus?: InitialFocus;
  className?: string;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  const focusFirst = useEffectEvent(() => {
    if (!ref.current || !scroller.current) return;
    const asked = unlessFocused(ref, initialFocus ?? scroller)("");
    if (asked === false) return;
    const first = asked === true ? firstTabbable(scroller.current) : asked;
    if (!first || first === scroller.current) scroller.current.tabIndex = -1;
    (first ?? scroller.current).focus({ preventScroll: true });
  });
  useEffect(() => {
    if (!ref.current) return;
    slideIn(ref.current, 1, { distance: 48 });
  }, []);
  const focusBefore = useRef<Element | null>(null);
  // In a layout effect: it runs again as `Suspense` shows a page hidden until its content came.
  useLayoutEffect(() => {
    const { activeElement, body } = document;
    focusBefore.current ??= activeElement;
    if (activeElement !== body && activeElement !== focusBefore.current) return;
    // The content comes just after the page.
    queueMicrotask(() => focusFirst());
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
