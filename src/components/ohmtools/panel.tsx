// ohmtools/design: shadcn/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { Kept, KeptHere, useKept, type Keep } from "@/components/ohmtools/kept";
import { Page } from "@/components/ohmtools/page";
import { PanelHeader } from "@/components/ohmtools/panel-header";
import { PanelSheet } from "@/components/ohmtools/panel-sheet";
import { usePage, useShell } from "@/components/ohmtools/app-shell";
import { comeAnewAbove } from "@/lib/ohmtools/in-turn";
import { focusTrail, focusWentAway, returnFocus, takeFocus } from "@/lib/ohmtools/page-focus";
import { currentStep, useStep } from "@/lib/ohmtools/steps";
import { useBack, useInTurn, useOpening } from "@/lib/ohmtools/use-back";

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
  const { slots, lastPage } = useShell();
  const page = open && step === "narrow";
  const sheet = step === "compact";
  const opening = useOpening(open, storageKey);
  const inTurn = useInTurn(open, opening, step);
  usePage(page, onClose, opening);
  useBack(page && onBack !== undefined, "sub", onBack, opening);
  // A page opened later lies over the panel: the sheet comes back as that closes.
  const cover = sheet && lastPage && lastPage.order > opening.order ? lastPage : undefined;
  const covered = cover !== undefined;
  // Covered it keeps a level of its own, under that page's.
  useBack(open && sheet, covered ? "page" : "popup", onClose, opening);
  // Not over what was opened as that page closed.
  const { order } = opening;
  const wasCovered = useRef(covered);
  useLayoutEffect(() => {
    if (open && sheet && wasCovered.current && !covered) comeAnewAbove(order);
    wasCovered.current = covered;
  }, [open, sheet, covered, order]);
  const range = { min: width.min, max: Math.max(width.min, width.max) };
  const initial = clamp(width.initial ?? DEFAULT_WIDTH.initial, range);
  const [stored, setStored] = useState(() => ({ key: storageKey, width: readWidth(storageKey) }));
  // One container may show several panels in turn: each keeps its own width.
  if (stored.key !== storageKey) setStored({ key: storageKey, width: readWidth(storageKey) });
  const [drag, setDrag] = useState<number | null>(null);
  const asked = Math.max(range.min, drag ?? stored.width ?? initial);

  const column = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (step === "wide" && opening.turned && column.current) takeFocus(column.current);
  }, [opening.turned, step]);
  const keep = useKept(open, covered);
  const place = <KeptHere keep={keep} />;
  const target = slots[step === "wide" ? "sidebar" : "page"];
  const container = sheet
    ? inTurn && (
        <PanelSheet
          open={open && !covered}
          label={title}
          opening={opening}
          initialFocus={initialFocus}
          focusBeforeCover={cover?.focusBefore}
          width={initial}
          onClose={onClose}
        >
          <PanelHeader
            title={title}
            subtitle={subtitle}
            actions={actions}
            onBack={onBack}
            backLabel={backLabel}
            onClose={onClose}
            closeLabel={closeLabel}
          />
          {place}
        </PanelSheet>
      )
    : open &&
      target &&
      createPortal(
        step === "wide" ? (
          <section
            ref={(element) => {
              column.current = element;
              return () => {
                if (currentStep() !== "wide" || !element?.contains(document.activeElement)) return;
                // A render alone comes here, too: only a sidebar that is gone gives it back.
                queueMicrotask(() => {
                  if (!element.isConnected) returnFocus(opening.focusBefore);
                });
              };
            }}
            aria-label={title}
            className="relative flex min-h-0 flex-col border-l outline-none"
            style={{ width: asked, minWidth: range.min, maxWidth: range.max }}
          >
            <ResizeEdge
              label={resizeLabel}
              width={clamp(asked, range)}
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
            {place}
          </section>
        ) : (
          <Page
            title={title}
            subtitle={subtitle}
            actions={actions}
            onBack={onBack ?? onClose}
            backLabel={backLabel}
            opening={opening}
          >
            {place}
          </Page>
        ),
        target,
      );
  return (
    <>
      {container}
      <Kept keep={keep} frame={`${step} ${inTurn}`} scrim={sheet ? "dimmed" : undefined}>
        <PanelBody sub={onBack !== undefined} comeBackAt={keep.comeBackAt}>
          {children}
        </PanelBody>
      </Kept>
    </>
  );
}

function PanelBody({
  sub,
  comeBackAt,
  children,
}: {
  sub: boolean;
  comeBackAt: Keep["comeBackAt"];
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const mainPlace = useRef(0);
  const shown = useRef(sub);
  const focusBefore = useRef<readonly HTMLElement[]>([]);
  useLayoutEffect(() => {
    if (shown.current === sub) return;
    shown.current = sub;
    const inMain = focusBefore.current;
    focusBefore.current = focusTrail();
    const element = scroller.current;
    if (!element || !focusWentAway()) return;
    element.tabIndex = -1;
    returnFocus([element, ...(sub ? [] : inMain.filter((one) => element.contains(one)))]);
    if (document.activeElement !== element) element.removeAttribute("tabindex");
  }, [sub]);
  return (
    <div
      ref={scroller}
      onScroll={({ currentTarget }) => {
        if (!sub) mainPlace.current = currentTarget.scrollTop;
      }}
      // Tab reaches a scroller without controls, but not one with a `tabindex` of -1.
      onBlur={({ target, currentTarget }) => {
        if (target === currentTarget && document.hasFocus()) target.removeAttribute("tabindex");
      }}
      className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] compact:px-6 [&[tabindex]]:outline-none"
    >
      {/* First: a view that scrolls to something as it appears does so after this. */}
      <ViewPlace sub={sub} scroller={scroller} mainPlace={mainPlace} comeBackAt={comeBackAt} />
      {children}
    </div>
  );
}

function ViewPlace({
  sub,
  scroller,
  mainPlace,
  comeBackAt,
}: {
  sub: boolean;
  scroller: RefObject<HTMLElement | null>;
  mainPlace: RefObject<number>;
  comeBackAt: Keep["comeBackAt"];
}) {
  const shown = useRef(sub);
  useLayoutEffect(() => {
    if (shown.current === sub) return;
    shown.current = sub;
    const element = scroller.current;
    const top = sub ? 0 : mainPlace.current;
    if (element?.isConnected) element.scrollTo({ top, behavior: "instant" });
    // Under a page, and would come back where the other view was.
    else if (element) comeBackAt(element, top);
  }, [sub, scroller, mainPlace, comeBackAt]);
  return null;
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
  // The columns shrink in proportion to the widths asked for: `ask` finds the one shown as `wanted`.
  const measure = (column: HTMLElement) => {
    const sidebar = column.parentElement;
    const row = sidebar?.parentElement;
    if (!sidebar || !row) return null;
    const padding = parseFloat(getComputedStyle(sidebar).paddingRight);
    const room = row.clientWidth * SIDEBAR_SHARE - padding;
    const others = { asked: 0, most: 0, least: 0 };
    for (const one of sidebar.children as HTMLCollectionOf<HTMLElement>) {
      if (one === column) continue;
      const { style } = one;
      const asked = parseFloat(style.width);
      others.asked += asked;
      others.most += Math.min(asked, parseFloat(style.maxWidth));
      others.least += parseFloat(style.minWidth);
    }
    return {
      width: column.getBoundingClientRect().width,
      ask: (wanted: number) => {
        const next = clamp(Math.min(room - others.least, wanted), range);
        if (next + others.most <= room || next >= room) return next;
        return Math.round((next * others.asked) / (room - next));
      },
    };
  };
  const endDrag = useRef<(() => void) | null>(null);
  useEffect(() => () => endDrag.current?.(), []);
  // Beside another column it may be narrower than asked for.
  const edge = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(width);
  useLayoutEffect(() => {
    const column = edge.current?.parentElement;
    if (!column) return;
    const observer = new ResizeObserver(() => setShown(Math.round(column.offsetWidth)));
    observer.observe(column, { box: "border-box" });
    return () => observer.disconnect();
  }, []);
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    const column = handle.parentElement;
    if (!column) return;
    handle.setPointerCapture(event.pointerId);
    const measured = measure(column);
    if (!measured) return;
    const startX = event.clientX;
    let last: number | null = null;
    const root = document.documentElement;
    root.style.cursor = "col-resize";
    root.style.userSelect = "none";
    handle.dataset.dragging = "";
    const move = (e: globalThis.PointerEvent) => {
      last = measured.ask(measured.width + startX - e.clientX);
      onDrag(last);
    };
    const end = () => {
      endDrag.current = null;
      handle.removeEventListener("pointermove", move);
      handle.removeEventListener("pointerup", end);
      handle.removeEventListener("pointercancel", end);
      root.style.cursor = "";
      root.style.userSelect = "";
      delete handle.dataset.dragging;
      if (last !== null) onDone(last);
    };
    endDrag.current = end;
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", end);
    handle.addEventListener("pointercancel", end);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // The browser's own, as Alt and the left arrow for back.
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const column = event.currentTarget.parentElement;
    const measured = column && measure(column);
    if (!measured) return;
    const step = event.shiftKey ? 64 : 16;
    const next =
      event.key === "ArrowLeft"
        ? measured.width + step
        : event.key === "ArrowRight"
          ? measured.width - step
          : event.key === "Home"
            ? range.min
            : event.key === "End"
              ? range.max
              : null;
    if (next === null) return;
    event.preventDefault();
    onDone(measured.ask(next));
  };
  return (
    <div
      ref={edge}
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      aria-valuenow={shown}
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
