// ohmtools/design: shadcn/src/components/ohmtools/app-shell.tsx (copied by `ohmtools-design add`, do not edit)
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { cn } from "@/lib/utils";
import { AppToaster } from "@/components/ohmtools/app-toaster";
import { ThemeProvider } from "@/components/ohmtools/theme-provider";
import { bottomBar, publishBarHeight } from "@/lib/ohmtools/bottom-bar-height";
import { fitsOneRow, showPicked } from "@/lib/ohmtools/header-row";
import { coverPages, focusedOrHidden, followFocus, returnFocus } from "@/lib/ohmtools/page-focus";
import { followHistory } from "@/lib/ohmtools/page-history";
import { SHORT_QUERY, useMedia, useStep } from "@/lib/ohmtools/steps";
import { useBack, useOpening, type Opening } from "@/lib/ohmtools/use-back";

type Slot = "views" | "bar" | "sidebar" | "page";

type OpenPage = Pick<Opening, "order" | "focusBefore">;

type Shell = {
  slots: Partial<Record<Slot, HTMLElement>>;
  // The page opened last.
  lastPage?: OpenPage;
  addPage: (opening: Omit<Opening, "turned">) => (closed: boolean) => void;
};

const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("An element group needs an <AppShell> around it.");
  return shell;
}

function useAddedPage(
  active: boolean,
  addPage: Shell["addPage"] | undefined,
  opening: Opening | undefined,
) {
  const own = useOpening(active);
  const { order, focusBefore } = opening ?? own;
  const step = useStep();
  const stepBefore = useRef(step);
  const closed = useEffectEvent(() => step === stepBefore.current);
  useLayoutEffect(() => {
    if (!active || !addPage) return;
    const remove = addPage({ order, focusBefore });
    return () => remove(closed());
  }, [active, addPage, order, focusBefore]);
  // Runs after every cleanup of the same commit, `remove` above included.
  useEffect(() => {
    stepBefore.current = step;
  }, [step]);
  return opening ?? own;
}

// `Page` needs what it returns: it tells which of several pages lies on top.
export function usePage(active: boolean, onBack?: () => void, opening?: Opening): Opening {
  const shown = useAddedPage(active, useShell().addPage, opening);
  useBack(active && onBack !== undefined, "page", onBack, shown);
  return shown;
}

// `null` outside an `AppShell` (a popup on an error screen): the caller falls
// back to another element.
export function usePageSlot(
  active: boolean,
  onBack?: () => void,
  opening?: Opening,
): HTMLElement | null {
  const shell = useContext(ShellContext);
  useAddedPage(active, shell?.addPage, opening);
  useBack(active, "dialog", onBack, opening);
  return shell?.slots.page ?? null;
}

function cover(slot: HTMLElement | undefined) {
  const top = coverPages(slot);
  publishBarHeight();
  // Of two pages a turn builds anew the lower one may have taken the focus.
  if (document.activeElement?.closest("[data-covered]")) top?.focus();
  return top;
}

export function AppShell({
  title,
  brand,
  actions,
  toasterLabel,
  className,
  children,
}: {
  title: string;
  brand: ReactNode;
  actions?: ReactNode;
  toasterLabel?: string;
  className?: string;
  children: ReactNode;
}) {
  const step = useStep();
  const [slots, setSlots] = useState<Shell["slots"]>({});
  // Not their number: a page that closes while another opens is a change, too.
  const [pages, setPages] = useState<readonly OpenPage[]>([]);
  const header = useRef<HTMLDivElement>(null);
  const brandRef = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  // Stable refs: a new function each render would unset and set the slot
  // again, a state change every render.
  const refs = useMemo(() => {
    const set = (name: Slot, element: HTMLElement | undefined) =>
      setSlots((current) =>
        current[name] === element ? current : { ...current, [name]: element },
      );
    const ref = (name: Slot) => (element: HTMLElement | null) => {
      if (!element) return;
      set(name, element);
      return () => set(name, undefined);
    };
    // The views take their element along to the other row or the bottom bar: built anew, they would
    // lose the focus.
    let views: HTMLElement | undefined;
    let focused: HTMLElement | null = null;
    const viewsIn = (className: string) => (place: HTMLElement | null) => {
      if (!place) return;
      const element = (views ??= document.createElement("div"));
      element.className = className;
      place.append(element);
      if (element.contains(focused)) focused?.focus({ preventScroll: true });
      set("views", element);
      return () => {
        // The style sheet may have hidden the bar, and with it the focus, before this runs.
        focused = focusedOrHidden();
        set("views", undefined);
      };
    };
    const viewsInBar = viewsIn("contents");
    const bar = (element: HTMLElement | null) => {
      if (!element) return;
      const stop = bottomBar(element);
      set("bar", element);
      return () => {
        stop?.();
        set("bar", undefined);
      };
    };
    return {
      views: viewsIn("flex w-max shrink-0 items-center gap-4 empty:hidden"),
      sidebar: ref("sidebar"),
      page: ref("page"),
      bar,
      barWithViews: (element: HTMLElement | null) => {
        const [stopBar, stopViews] = [bar(element), viewsInBar(element)];
        return () => {
          stopViews?.();
          stopBar?.();
        };
      },
    };
  }, []);
  const focusBefore = useRef<readonly HTMLElement[] | null>(null);
  const addPage = useCallback(({ order, focusBefore: before }: Omit<Opening, "turned">) => {
    const page = { order, focusBefore: before };
    focusBefore.current = null;
    setPages((open) => [...open, page]);
    // Not closed: another step shows it as a sheet, a sidebar or a dialog.
    return (closed: boolean) => {
      if (closed) focusBefore.current = before;
      setPages((open) => open.filter((one) => one !== page));
    };
  }, []);
  const pageSlot = slots.page;
  // After the render without the page: until then the rest is inert.
  useLayoutEffect(() => {
    const top = cover(pageSlot);
    if (focusBefore.current) returnFocus([...(top ? [top] : []), ...focusBefore.current]);
    focusBefore.current = null;
  }, [pages, pageSlot]);
  // A page that loads lazily or is replaced comes without a change of `pages`.
  useEffect(() => {
    if (!pageSlot) return;
    const observer = new MutationObserver(() => cover(pageSlot));
    observer.observe(pageSlot, { childList: true });
    return () => observer.disconnect();
  }, [pageSlot]);
  const lastPage = pages.toSorted((a, b) => a.order - b.order).at(-1);
  const shell = useMemo(() => ({ slots, lastPage, addPage }), [slots, lastPage, addPage]);
  useEffect(followHistory, []);
  useEffect(() => followFocus(header.current), []);

  const [wrap, setWrap] = useState(false);
  const viewsSlot = slots.views;
  const [sizes, resized] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => resized());
    for (const element of [header.current, brandRef.current, actionsRef.current, viewsSlot]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [step, viewsSlot]);
  const short = useMedia(SHORT_QUERY);
  const oneRow = () => {
    const row = header.current;
    if (!row || step === "narrow") return true;
    const style = getComputedStyle(row);
    return fitsOneRow({
      room: row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      brand: brandRef.current?.offsetWidth ?? 0,
      views: viewsSlot?.offsetWidth ?? 0,
      actions: actionsRef.current?.offsetWidth ?? 0,
      short,
    });
  };
  // Into two rows only in the commit after a resize, not in the observer or with the step: until
  // then the app is still shrinking its brand, views and actions for it, and one row may hold them.
  useLayoutEffect(() => setWrap(!oneRow()), [sizes, viewsSlot, short]);
  useLayoutEffect(() => {
    if (oneRow()) setWrap(false);
  }, [step]);
  useLayoutEffect(() => showPicked(viewsSlot), [sizes, viewsSlot, short, wrap]);

  const inert = pages.length > 0;
  // The padding leaves room for the focus ring, which the scroller would cut off.
  const scrolling =
    "-m-1 min-w-0 overflow-x-auto p-1 [scrollbar-width:none] has-[>div:empty]:hidden";
  const views = <div ref={refs.views} className={short ? scrolling : "contents"} />;

  return (
    <ShellContext value={shell}>
      <ThemeProvider>
        <div className={cn("relative flex h-dvh flex-col overflow-hidden text-sm", className)}>
          <h1 className="sr-only">{title}</h1>
          <header
            inert={inert}
            className="flex shrink-0 flex-col border-b pt-[env(safe-area-inset-top)] supports-[-webkit-touch-callout:none]:[@media(display-mode:standalone)]:[@media(height>=600px),(orientation:portrait)]:pt-[calc(env(safe-area-inset-top)+2px)]"
          >
            <div
              ref={header}
              className="flex h-14 items-center gap-4 pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] short:h-12 compact:pr-[max(1.5rem,env(safe-area-inset-right))] compact:pl-[max(1.5rem,env(safe-area-inset-left))]"
            >
              <div ref={brandRef} className="flex min-w-0 items-center gap-2 compact:shrink-0">
                {brand}
              </div>
              {step !== "narrow" && !wrap && (
                <>
                  <div
                    aria-hidden
                    className="h-6 w-px shrink-0 bg-border has-[+div>div:empty]:hidden"
                  />
                  {views}
                </>
              )}
              {/* `ml-auto`, not a spacer: an empty item would cost a second gap. */}
              <div ref={actionsRef} className="-mr-2 ml-auto flex shrink-0 items-center gap-2">
                {actions}
              </div>
            </div>
            {step !== "narrow" && wrap && (
              <div className="flex h-12 items-center overflow-x-auto pr-[max(1.5rem,env(safe-area-inset-right))] pb-2 pl-[max(1.5rem,env(safe-area-inset-left))]">
                {views}
              </div>
            )}
          </header>
          <div inert={inert} className="flex min-h-0 flex-1">
            <main
              data-vt="view"
              className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden"
            >
              {children}
            </main>
            <aside
              ref={refs.sidebar}
              data-vt="panel"
              className="hidden min-h-0 max-w-1/2 shrink-0 flex-row pr-[env(safe-area-inset-right)] wide:flex wide:empty:hidden"
            />
          </div>
          <div
            inert={inert}
            ref={step === "narrow" ? refs.barWithViews : refs.bar}
            className="flex shrink-0 flex-col gap-3 border-t pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] empty:hidden has-[>div:only-child:empty]:hidden compact:hidden"
          />
          <div
            ref={refs.page}
            className="absolute inset-0 z-10 flex flex-col bg-background pt-[env(safe-area-inset-top)] pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)] empty:hidden supports-[-webkit-touch-callout:none]:[@media(display-mode:standalone)]:[@media(height>=600px),(orientation:portrait)]:pt-[calc(env(safe-area-inset-top)+2px)]"
          />
          {/* Keeps iOS 26 from blurring the top edge (specs/app-shell.md, "App shell").
              No `pointer-events-none`: WebKit finds this box by hit testing. */}
          <div
            aria-hidden
            className="fixed inset-x-0 top-0 z-40 hidden h-[calc(env(safe-area-inset-top)+12px)] bg-background supports-[-webkit-touch-callout:none]:[@media(display-mode:standalone)]:[@media(height>=600px),(orientation:portrait)]:block"
          />
          <AppToaster containerAriaLabel={toasterLabel} />
        </div>
      </ThemeProvider>
    </ShellContext>
  );
}
