// ohmtools/design: shadcn/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import { useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Page } from "@/components/ohmtools/page";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { PanelSheet } from "@/components/ohmtools/panel-sheet";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { useStep } from "@/lib/ohmtools/steps";
import { useBack } from "@/lib/ohmtools/use-back";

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
  onBack?: () => void;
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  width?: PanelWidth;
  storageKey: string;
  initialFocus?: boolean;
  closeLabel?: string;
  backLabel?: string;
  resizeLabel?: string;
  children: ReactNode;
}) {
  const step = useStep();
  const { slots } = useShell();
  const page = open && step === "narrow";
  usePage(page, onClose);
  useBack(page && onBack !== undefined, "sub", onBack);
  const range = { min: width.min, max: Math.max(width.min, width.max) };
  const initial = clamp(width.initial ?? DEFAULT_WIDTH.initial, range);
  const [stored, setStored] = useState(() => ({ key: storageKey, width: readWidth(storageKey) }));
  // One container may show several panels in turn: each keeps its own width.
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
            // The initial width is not stored, so a later `initial` applies.
            const keep = next === null || next === initial ? null : next;
            setStored({ key: storageKey, width: keep });
            writeWidth(storageKey, keep);
          }}
        />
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
      </section>
    ) : (
      <Page
        title={title}
        subtitle={subtitle}
        actions={actions}
        onBack={onBack ?? onClose}
        backLabel={backLabel}
      >
        {body}
      </Page>
    ),
    target,
  );
}

// In px.
export type PanelWidth = { min: number; max: number; initial?: number };

const DEFAULT_WIDTH = { min: 280, max: 480, initial: 340 } satisfies PanelWidth;

// The same share as `max-w-1/2` on `AppShell`'s sidebar.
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
  onDrag: (width: number) => void;
  onDone: (width: number | null) => void;
}) {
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
