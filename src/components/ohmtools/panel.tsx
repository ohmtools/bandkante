// ohmtools/design: shadcn/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import { useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { PanelSheet } from "@/components/ohmtools/panel-sheet";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { transition } from "@/lib/ohmtools/motion";
import { currentStep, useMedia, useStep, TWO_PANELS_QUERY } from "@/lib/ohmtools/steps";

// The element group "Panel" (DESIGN.md, "Which group"): used beside the
// content, for longer and again and again. A page of its own on phones (back
// arrow), a sheet from the right over the content on compact screens, a
// closable sidebar beside the content on wide screens. Open one panel at a
// time; `usePanel()` holds the state and moves it the design's way. Where two
// fit beside the content (from 100rem), `usePanels()` keeps up to two open,
// each a sidebar of its own, the newer one on the right; on phones and
// compact screens it keeps one. A sub view of the panel (zeiteisen's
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

export type OpenState = {
  open: boolean;
  show: () => void;
  hide: () => void;
  toggle: () => void;
};

// Open state for a panel, moved the design's way: on wide screens the
// sidebar slides in from the right, on phones the page comes in from the
// right and goes back to it; a compact sheet moves on its own.
export function usePanel(initial = false): OpenState {
  return useOpenState(initial, (step, next) =>
    step === "wide" ? "panel" : step === "narrow" ? (next ? "forward" : "back") : null,
  );
}

// Open state for several panels at once. On wide screens with room for two
// (`TWO_PANELS_QUERY`, from 100rem) up to two are open side by side, else one:
// opening another closes the one opened first. On compact screens (a sheet)
// and phones (a page) it is always one, the one opened last; when the window
// narrows, the panel opened last stays. Moves like `usePanel()`.
export type PanelsState<Key extends string> = {
  // The open panels, the one opened first first.
  open: readonly Key[];
  isOpen: (key: Key) => boolean;
  show: (key: Key) => void;
  hide: (key: Key) => void;
  toggle: (key: Key) => void;
};

export function usePanels<Key extends string>(initial: readonly Key[] = []): PanelsState<Key> {
  const step = useStep();
  const two = useMedia(TWO_PANELS_QUERY) && step === "wide";
  const max = two ? 2 : 1;
  const [keys, setKeys] = useState<readonly Key[]>(initial);
  const open = keys.slice(-max);
  const change = (next: readonly Key[]) => {
    const now = currentStep();
    const kind =
      now === "wide" ? "panel" : now === "narrow" ? (next.length > 0 ? "forward" : "back") : null;
    if (kind) transition(kind, () => setKeys(next));
    else setKeys(next);
  };
  const isOpen = (key: Key) => open.includes(key);
  const show = (key: Key) => {
    if (!isOpen(key)) change([...open.filter((one) => one !== key), key].slice(-max));
  };
  const hide = (key: Key) => {
    if (isOpen(key)) change(open.filter((one) => one !== key));
  };
  return { open, isOpen, show, hide, toggle: (key) => (isOpen(key) ? hide(key) : show(key)) };
}

// The same for an area: its pages on phones and compact screens come in from
// the right; on wide screens it is a dialog, which moves on its own.
// `showSection(key)` opens it at one section (a "Constants changed" chip
// opening the constants): the dialog with that section selected, on phones
// and compact screens that section's page, whose back arrow leads to the list
// of sections. `show()` opens it as it was.
export type AreaState = OpenState & {
  // The section to open at, set by `showSection`; pass it to `Area`.
  section: string | undefined;
  showSection: (key: string) => void;
};

export function useArea(initial = false): AreaState {
  const [section, setSection] = useState<string | undefined>(undefined);
  const state = useOpenState(initial, (step, next) =>
    step === "wide" ? null : next ? "forward" : "back",
  );
  return {
    ...state,
    show: () => {
      setSection(undefined);
      state.show();
    },
    section,
    showSection: (key) => {
      setSection(key);
      state.show();
    },
  };
}

function useOpenState(
  initial: boolean,
  kindOf: (step: ReturnType<typeof currentStep>, next: boolean) => string | null,
): OpenState {
  const [open, setOpen] = useState(initial);
  const change = (next: boolean) => {
    if (next === open) return;
    const kind = kindOf(currentStep(), next);
    if (kind) transition(kind, () => setOpen(next));
    else setOpen(next);
  };
  return {
    open,
    show: () => change(true),
    hide: () => change(false),
    toggle: () => change(!open),
  };
}
