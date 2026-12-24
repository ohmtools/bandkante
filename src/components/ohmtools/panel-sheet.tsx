// ohmtools/design: shadcn/src/components/ohmtools/panel-sheet.tsx (copied by `ohmtools-design add`, do not edit)
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { focusAfter, focusLastIn, onePopupPerEsc, unlessFocused } from "@/lib/ohmtools/page-focus";
import type { PopupActions } from "@/components/ohmtools/phone-drawer";
import type { Opening } from "@/lib/ohmtools/use-back";

export function PanelSheet({
  open,
  label,
  initialFocus = true,
  focusBeforeCover,
  opening,
  width = 380,
  onClose,
  children,
}: {
  open: boolean;
  label?: string;
  initialFocus?: boolean;
  // Given while a page covers the sheet: what had the focus as that opened gets it back.
  focusBeforeCover?: readonly HTMLElement[];
  opening?: Opening;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const w = Math.max(380, width);
  const popup = useRef<HTMLDivElement>(null);
  const actions = useRef<PopupActions>(null);
  // Covered in the moment it opens, Base UI would never finish closing it.
  useLayoutEffect(() => {
    if (!open && !popup.current) actions.current?.unmount();
  }, [open]);
  const before = useRef<readonly HTMLElement[]>([]);
  useLayoutEffect(() => {
    if (focusBeforeCover) before.current = focusBeforeCover;
  }, [focusBeforeCover]);
  const firstFocus = () =>
    !focusLastIn(popup.current, before.current, opening?.turned) && initialFocus;
  return (
    <Sheet
      actionsRef={actions}
      open={open}
      onOpenChange={onePopupPerEsc((next) => {
        if (!next) onClose();
      })}
    >
      <SheetContent
        ref={popup}
        side="right"
        aria-label={label}
        showCloseButton={false}
        initialFocus={unlessFocused(popup, firstFocus)}
        finalFocus={opening && focusAfter(opening)}
        style={{ width: w }}
        className="max-w-[calc(100%-2rem)] gap-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] data-[side=right]:sm:max-w-[calc(100%-2rem)]"
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
