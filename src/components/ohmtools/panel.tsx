// ohmtools/design: shadcn/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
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
// to the panel's main view. On wide screens the person drags the sidebar's
// left edge to the width they like, within the panel's `width` range; the
// width stays on this device (`storageKey`).
export function Panel({
  open,
  onClose,
  onBack,
  title,
  subtitle,
  actions,
  width = DEFAULT_WIDTH,
  storageKey,
  initialFocus = true,
  closeLabel = "Close",
  backLabel = "Back",
  resizeLabel = "Width",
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
  // The sidebar's width in px on wide screens: the range the person may drag
  // it in, and where it starts (`initial`, else 340 within the range). The
  // compact sheet takes `initial` from 380px on; on phones the panel is a
  // page of the screen's width.
  width?: PanelWidth;
  // The localStorage key the width the person gave the sidebar is kept
  // under, on this device: the app's own prefix, one key per panel
  // (`bandkante:width-measure`).
  storageKey: string;
  // `false`: the compact sheet leaves the focus to the panel, which takes
  // it on its own (a text area opened by a shortcut).
  initialFocus?: boolean;
  closeLabel?: string;
  backLabel?: string;
  // The name of the sidebar's edge that changes its width.
  resizeLabel?: string;
  // The panel's content; it scrolls inside the panel.
  children: ReactNode;
}) {
  const step = useStep();
  const { slots } = useShell();
  usePage(open && step === "narrow");
  const range = { min: width.min, max: Math.max(width.min, width.max) };
  const initial = clamp(width.initial ?? DEFAULT_WIDTH.initial, range);
  const [stored, setStored] = useState(() => ({ key: storageKey, width: readWidth(storageKey) }));
  // One container for several panels (zeiteisen's groups and notes) passes
  // the key of the one it shows: each keeps its own width.
  if (stored.key !== storageKey) setStored({ key: storageKey, width: readWidth(storageKey) });
  const [drag, setDrag] = useState<number | null>(null);
  const shown = clamp(drag ?? stored.width ?? initial, range);

  const body = (
    <div className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] compact:px-6">
      {children}
    </div>
  );
  if (step === "compact") {
    return (
      <PanelSheet open={open} initialFocus={initialFocus} width={initial} onClose={onClose}>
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
  // two open panels stand side by side. Where the window leaves less room
  // than the width asks for (the sidebar takes at most half of it), the
  // column gives way down to `min`.
  return createPortal(
    step === "wide" ? (
      <section
        aria-label={title}
        className="relative flex min-h-0 flex-col border-l"
        style={{ width: shown, minWidth: range.min }}
      >
        <ResizeEdge
          label={resizeLabel}
          width={shown}
          range={range}
          onDrag={setDrag}
          onDone={(next) => {
            setDrag(null);
            // Back at the start: nothing to keep, a later `initial` applies.
            const keep = next === null || next === initial ? null : next;
            setStored({ key: storageKey, width: keep });
            writeWidth(storageKey, keep);
          }}
        />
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

// A panel's width range on wide screens, in px.
export type PanelWidth = { min: number; max: number; initial?: number };

const DEFAULT_WIDTH = { min: 280, max: 480, initial: 340 } satisfies PanelWidth;

// The sidebar takes at most this part of the window (`AppShell`'s
// `wide:max-w-1/2`): the content keeps the other half.
const SIDEBAR_SHARE = 0.5;

const clamp = (value: number, { min, max }: { min: number; max: number }) =>
  Math.round(Math.min(max, Math.max(min, value)));

function readWidth(key: string): number | null {
  try {
    const value = Number(localStorage.getItem(key));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeWidth(key: string, value: number | null) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    // No storage (a private window): the width lasts until the page closes.
  }
}

// The sidebar's left edge: drag it (or focus it and use the arrow keys,
// Home and End) to change the width; a double click returns to the panel's
// own width. Inside the column, over the line, so it covers neither the
// content's scrollbar nor its edge; wider for a finger.
function ResizeEdge({
  label,
  width,
  range,
  onDrag,
  onDone,
}: {
  label: string;
  width: number;
  range: { min: number; max: number };
  // The width while dragging.
  onDrag: (width: number) => void;
  // The width to keep; `null`: the panel's own.
  onDone: (width: number | null) => void;
}) {
  // How far the column may grow: its own maximum, and no further than the
  // sidebar's share of the window allows.
  const limit = (column: HTMLElement) => {
    const sidebar = column.parentElement;
    const row = sidebar?.parentElement;
    if (!sidebar || !row) return range.max;
    const room = row.clientWidth * SIDEBAR_SHARE - sidebar.getBoundingClientRect().width;
    return Math.min(range.max, column.getBoundingClientRect().width + Math.max(0, room));
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const column = handle.parentElement;
    if (!column) return;
    handle.setPointerCapture(event.pointerId);
    const startX = event.clientX;
    const start = column.getBoundingClientRect().width;
    const most = limit(column);
    let last = width;
    const root = document.documentElement;
    root.style.cursor = "col-resize";
    root.style.userSelect = "none";
    handle.dataset.dragging = "";
    // The sidebar is on the right: dragging to the left widens it.
    const move = (e: globalThis.PointerEvent) => {
      last = clamp(Math.min(most, start + startX - e.clientX), range);
      onDrag(last);
    };
    const end = () => {
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      root.style.cursor = "";
      root.style.userSelect = "";
      delete handle.dataset.dragging;
      onDone(last);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const column = event.currentTarget.parentElement;
    const most = column ? limit(column) : range.max;
    const step = event.shiftKey ? 64 : 16;
    const next =
      event.key === "ArrowLeft"
        ? width + step
        : event.key === "ArrowRight"
          ? width - step
          : event.key === "Home"
            ? range.min
            : event.key === "End"
              ? most
              : null;
    if (next === null) return;
    event.preventDefault();
    onDone(clamp(Math.min(most, next), range));
  };
  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={width}
      aria-valuemin={range.min}
      aria-valuemax={range.max}
      tabIndex={0}
      onPointerDown={onPointerDown}
      onKeyDown={onKeyDown}
      onDoubleClick={() => onDone(null)}
      className="group/edge absolute inset-y-0 -left-px z-10 w-2 cursor-col-resize touch-none outline-none pointer-coarse:w-4"
    >
      <span
        aria-hidden
        className="absolute inset-y-0 left-0 w-0.5 bg-ring opacity-0 transition-opacity group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100 group-data-dragging/edge:opacity-100"
      />
    </div>
  );
}
