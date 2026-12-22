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
import { bottomBar } from "@/lib/ohmtools/bottom-bar-height";
import { coverPages, focusTrail, followFocus, returnFocus } from "@/lib/ohmtools/page-focus";
import { followHistory } from "@/lib/ohmtools/page-history";
import { useStep } from "@/lib/ohmtools/steps";
import { useBack } from "@/lib/ohmtools/use-back";

type Slot = "views" | "bar" | "sidebar" | "page";

type Shell = {
  slots: Partial<Record<Slot, HTMLElement>>;
  addPage: () => (closed: boolean) => void;
};

const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("An element group needs an <AppShell> around it.");
  return shell;
}

function useAddedPage(active: boolean, addPage: Shell["addPage"] | undefined) {
  const step = useStep();
  const stepBefore = useRef(step);
  const closed = useEffectEvent(() => step === stepBefore.current);
  useEffect(() => {
    if (!active || !addPage) return;
    const remove = addPage();
    return () => remove(closed());
  }, [active, addPage]);
  // Runs after every cleanup of the same commit, `remove` above included.
  useEffect(() => {
    stepBefore.current = step;
  }, [step]);
}

export function usePage(active: boolean, onBack?: () => void) {
  useAddedPage(active, useShell().addPage);
  useBack(active && onBack !== undefined, "page", onBack);
}

// `null` outside an `AppShell` (a popup on an error screen): the caller falls
// back to another element.
export function usePageSlot(active: boolean, onBack?: () => void): HTMLElement | null {
  const shell = useContext(ShellContext);
  useAddedPage(active, shell?.addPage);
  useBack(active, "dialog", onBack);
  return shell?.slots.page ?? null;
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
  // An object: a page that closes while another opens is a change, too.
  const [pages, setPages] = useState({ open: 0 });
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
    return {
      views: ref("views"),
      sidebar: ref("sidebar"),
      page: ref("page"),
      bar: (element: HTMLElement | null) => {
        if (!element) return;
        const stop = bottomBar(element);
        set("bar", element);
        return () => {
          stop?.();
          set("bar", undefined);
        };
      },
    };
  }, []);
  const focusBefore = useRef<readonly HTMLElement[] | null>(null);
  const addPage = useCallback(() => {
    const before = focusTrail();
    focusBefore.current = null;
    setPages(({ open }) => ({ open: open + 1 }));
    // Not closed: another step shows it as a sheet, a sidebar or a dialog.
    return (closed: boolean) => {
      if (closed) focusBefore.current = before;
      setPages(({ open }) => ({ open: open - 1 }));
    };
  }, []);
  const pageSlot = slots.page;
  // After the render without the page: until then the rest is inert.
  useLayoutEffect(() => {
    const top = coverPages(pageSlot);
    if (focusBefore.current) returnFocus([...(top ? [top] : []), ...focusBefore.current]);
    focusBefore.current = null;
  }, [pages, pageSlot]);
  const shell = useMemo(() => ({ slots, addPage }), [slots, addPage]);
  useEffect(followHistory, []);
  useEffect(followFocus, []);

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
  const fitsOneRow = () => {
    const row = header.current;
    if (!row || step === "narrow") return true;
    const views = viewsSlot?.offsetWidth ?? 0;
    // 41: three 16px gaps and the 1px divider, less the 8px the actions reach
    // into the padding.
    const need =
      (brandRef.current?.offsetWidth ?? 0) + views + (actionsRef.current?.offsetWidth ?? 0) + 41;
    const style = getComputedStyle(row);
    const room = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return views === 0 || need <= room;
  };
  // Into two rows only in the commit after a resize, not in the observer or with the step: until
  // then the app is still shrinking its brand, views and actions for it, and one row may hold them.
  useLayoutEffect(() => setWrap(!fitsOneRow()), [sizes, viewsSlot]);
  useLayoutEffect(() => {
    if (fitsOneRow()) setWrap(false);
  }, [step]);

  const inert = pages.open > 0;
  const views = (
    <div ref={refs.views} className="flex w-max shrink-0 items-center gap-4 empty:hidden" />
  );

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
                    className="h-6 w-px shrink-0 bg-border has-[+div:empty]:hidden"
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
            ref={refs.bar}
            className="flex shrink-0 flex-col gap-3 border-t pt-4 pr-[max(1rem,env(safe-area-inset-right))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] empty:hidden compact:hidden"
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
