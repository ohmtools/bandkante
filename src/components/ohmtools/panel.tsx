// ohmtools/design: shadcn/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { PanelSheet } from "@/components/ohmtools/panel-sheet";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { useStep } from "@/lib/ohmtools/steps";

// The element group "Panel" (DESIGN.md, "Which group"): used beside the
// content, for longer and again and again. A page of its own on phones (back
// arrow), a sheet from the right over the content on compact screens, a
// closable sidebar beside the content on wide screens. `usePanels()`
// (`lib/ohmtools/open-state.ts`) holds the open state of an app's panels and moves it the design's way: one at a
// time, or where the app allows two and they fit beside the content (from
// 100rem) up to two, each a sidebar of its own. A sub view of the panel (zeiteisen's
// category) passes `onBack`: its back arrow shows on every step and returns
// to the panel's main view.
export function Panel({
  open,
  onClose,
  onBack,
  title,
  subtitle,
  actions,
  width = 340,
  initialFocus = true,
  closeLabel = "Close",
  backLabel = "Back",
  children,
}: {
  open: boolean;
  onClose: () => void;
  // A sub view is shown: back to the panel's main view.
  onBack?: () => void;
  title: string;
  subtitle?: string;
  // Icon buttons beside the title.
  actions?: ReactNode;
  // The sidebar's width in px on wide screens (340 by default): narrower for
  // a few values, wider for a large chart. The compact sheet takes it from
  // 380px on; on phones the panel is a page of the screen's width.
  width?: number;
  // `false`: the compact sheet leaves the focus to the panel, which takes
  // it on its own (a text area opened by a shortcut).
  initialFocus?: boolean;
  closeLabel?: string;
  backLabel?: string;
  // The panel's content; it scrolls inside the panel.
  children: ReactNode;
}) {
  const step = useStep();
  const { slots } = useShell();
  usePage(open && step === "narrow");

  const body = (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] compact:px-6">
      {children}
    </div>
  );
  if (step === "compact") {
    return (
      <PanelSheet open={open} initialFocus={initialFocus} width={width} onClose={onClose}>
        <PanelHeader
          title={title}
          subtitle={subtitle}
          actions={actions}
          onBack={onBack}
          backLabel={backLabel}
          onClose={onClose}
          closeLabel={closeLabel}
        />
        {body}
      </PanelSheet>
    );
  }
  const target = slots[step === "wide" ? "sidebar" : "page"];
  if (!open || !target) return null;
  const header = (
    <PanelHeader
      title={title}
      subtitle={subtitle}
      actions={actions}
      backLabel={backLabel}
      {...(step === "wide" ? { onBack, onClose, closeLabel } : { onBack: onBack ?? onClose })}
    />
  );
  // Wide: a column of its own in the sidebar, with the line on its left, so
  // two open panels stand side by side.
  return createPortal(
    step === "wide" ? (
      <section
        aria-label={title}
        className="flex min-h-0 shrink-0 flex-col border-l"
        style={{ width }}
      >
        {header}
        {body}
      </section>
    ) : (
      <>
        {header}
        {body}
      </>
    ),
    target,
  );
}
