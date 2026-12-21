// ohmtools/design: shadcn/src/components/ohmtools/panel-sheet.tsx (copied by `ohmtools-design add`, do not edit)
import type { ReactNode } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";

export function PanelSheet({
  open,
  initialFocus = true,
  width = 380,
  onClose,
  children,
}: {
  open: boolean;
  initialFocus?: boolean;
  width?: number;
  onClose: () => void;
  children: ReactNode;
}) {
  const w = Math.max(380, width);
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        initialFocus={initialFocus}
        style={{ width: w }}
        className="max-w-[calc(100%-2rem)] gap-0 pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] data-[side=right]:sm:max-w-[calc(100%-2rem)]"
      >
        {children}
      </SheetContent>
    </Sheet>
  );
}
