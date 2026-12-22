// ohmtools/design: shadcn/src/components/ohmtools/app-shell.tsx (copied by `ohmtools-design add`, do not edit)
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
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
import { focusAlong, pathOf } from "@/lib/ohmtools/page-focus";
import { useMedia, useStep, SHORT_QUERY } from "@/lib/ohmtools/steps";

type Slot = "views" | "bar" | "sidebar" | "page";

type Shell = {
  slots: Partial<Record<Slot, HTMLElement>>;
  addPage: () => () => void;
};

const ShellContext = createContext<Shell | null>(null);

export function useShell(): Shell {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("An element group needs an <AppShell> around it.");
  return shell;
}

export function usePage(active: boolean) {
  const { addPage } = useShell();
  useEffect(() => (active ? addPage() : undefined), [active, addPage]);
}

// `null` outside an `AppShell` (a popup on an error screen): the caller falls
// back to another element.
export function usePageSlot(active: boolean): HTMLElement | null {
  const shell = useContext(ShellContext);
  const addPage = shell?.addPage;
  useEffect(() => (active && addPage ? addPage() : undefined), [active, addPage]);
  return shell?.slots.page ?? null;
}

// Not `scrollWidth`: that counts the tabs' indicator where it sticks out of its list.
function contentWidth(row: HTMLElement | undefined): number {
  const boxes = Array.from(row?.children ?? [], (child) => child.getBoundingClientRect()).filter(
    (box) => box.width > 0,
  );
  if (boxes.length === 0) return 0;
  return Math.max(...boxes.map((box) => box.right)) - Math.min(...boxes.map((box) => box.left));
}

export function AppShell({
  title,
  brand,
  actions,
  className,
  children,
}: {
  title: string;
  brand: ReactNode;
  actions?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const step = useStep();
  const short = useMedia(SHORT_QUERY);
  const [slots, setSlots] = useState<Shell["slots"]>({});
  const [pages, setPages] = useState(0);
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
  const addPage = useCallback(() => {
    setPages((n) => n + 1);
    return () => setPages((n) => n - 1);
  }, []);
  const shell = useMemo(() => ({ slots, addPage }), [slots, addPage]);

  const [wrap, setWrap] = useState(false);
  const [sizes, resized] = useReducer((count: number) => count + 1, 0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => resized());
    for (const element of [header.current, brandRef.current, actionsRef.current, slots.views]) {
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [step, short, slots.views]);
  const fitsOneRow = () => {
    const row = header.current;
    if (!row || step === "narrow" || short) return true;
    const views = contentWidth(slots.views);
    // 49: three 16px gaps and the 1px divider.
    const need =
      (brandRef.current?.offsetWidth ?? 0) + views + (actionsRef.current?.offsetWidth ?? 0) + 49;
    const style = getComputedStyle(row);
    const room = row.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    return views === 0 || Math.round(need) <= room;
  };
  // Into two rows only in the commit after a resize, not in the observer or with the step: until
  // then the app is still shrinking its brand, views and actions for it, and one row may hold them.
  useLayoutEffect(() => setWrap(!fitsOneRow()), [sizes, slots.views]);
  useLayoutEffect(() => {
    if (fitsOneRow()) setWrap(false);
  }, [step, short]);

  const inert = pages > 0;
  const frame = useRef<HTMLDivElement>(null);
  const opener = useRef<readonly Element[]>([]);
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    opener.current = [root];
    const remember = ({ target }: Event) => {
      if (target instanceof Element && !slots.page?.contains(target)) {
        opener.current = pathOf(target, root);
      }
    };
    // The click as well: Safari does not focus the button it presses.
    const events = ["focusin", "click"];
    for (const event of events) root.addEventListener(event, remember, true);
    return () => {
      for (const event of events) root.removeEventListener(event, remember, true);
    };
  }, [slots.page]);
  useEffect(() => {
    if (!inert) return;
    return () => {
      if ((document.activeElement ?? document.body) === document.body) focusAlong(opener.current);
    };
  }, [inert]);
  const views = (
    <div ref={refs.views} className="flex w-max min-w-0 items-center gap-4 empty:hidden" />
  );

  return (
    <ShellContext value={shell}>
      <ThemeProvider>
        <div
          ref={frame}
          className={cn("relative flex h-dvh flex-col overflow-hidden text-sm", className)}
        >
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
          <AppToaster />
        </div>
      </ThemeProvider>
    </ShellContext>
  );
}
