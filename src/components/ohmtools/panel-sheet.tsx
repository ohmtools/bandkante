// ohmtools/design: shadcn/src/components/ohmtools/panel-sheet.tsx (copied by `ohmtools-design add`, do not edit)
import type { ReactNode } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { focusAfter, onePopupPerEsc } from "@/lib/ohmtools/page-focus";
import type { Opening } from "@/lib/ohmtools/use-back";

export function PanelSheet({
  open,
  label,
  initialFocus = true,
  opening,
  width = 380,
  onClose,
  children,
}: {
  open: boolean;
  label?: string;
  initialFocus?: boolean;
  opening?: Opening;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const w = Math.max(380, width);
  return (
    <Sheet
      open={open}
      onOpenChange={onePopupPerEsc((next) => {
        if (!next) onClose();
      })}
    >
      <SheetContent
        side="right"
        aria-label={label}
        showCloseButton={false}
        initialFocus={initialFocus}
        finalFocus={opening && focusAfter(opening)}
        style={{ width: w }}
        className="max-w-[calc(100%-2rem)] gap-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] data-[side=right]:sm:max-w-[calc(100%-2rem)]"
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
