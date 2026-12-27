// ohmtools/design: solid/src/components/ohmtools/app-shell.tsx (copied by `ohmtools-design add`, do not edit)
import { createMediaQuery } from "@solid-primitives/media";
import { createResizeObserver } from "@solid-primitives/resize-observer";
import { Dynamic, type JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
  onSettled,
  Show,
} from "solid-js";
import { BOTTOM_BAR } from "~/lib/ohmtools/bottom-bar";
import { watchPresses } from "~/lib/ohmtools/double-press";
import { fitsOneRow } from "~/lib/ohmtools/header-row";
import { followFocus } from "~/lib/ohmtools/last-used";
import { late, lost } from "~/lib/ohmtools/late";
import { createColumns } from "~/lib/ohmtools/panel-width";
import { QUERIES } from "~/lib/ohmtools/steps";
import { type Locale, WORDS } from "~/lib/ohmtools/words";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { createCovers, ShellContext, hasEditor } from "./shell-context";

const parts = late(() => import("./app-shell-parts"));

/** The frame of an app: header, views, content, panels, exactly one window high. */
export function AppShell(props: {
  /** The app's language, for what the design says itself: "Close", "Back", the calendar's days */
  locale: Locale;
  /** The app's name, the page's only `<h1>`, for screen readers */
  title: string;
  /** Logo and name at the left of the header. They give way to the buttons (`truncate`). */
  brand: JSX.Element;
  /** Buttons at the right of the header, the settings last */
  actions?: JSX.Element;
  children: JSX.Element;
}) {
  const [root, setRoot] = createSignal<HTMLElement>();
  const [brand, setBrand] = createSignal<HTMLElement>();
  const [views, setViews] = createSignal<HTMLElement>();
  const [viewsScroller, setViewsScroller] = createSignal<HTMLElement>();
  const [actions, setActions] = createSignal<HTMLElement>();
  const [main, setMain] = createSignal<HTMLElement>();
  const [aside, setAside] = createSignal<HTMLElement>();
  const [covers, setCovers] = createSignal<HTMLElement>();
  const { top, createCover } = createCovers();
  const { createColumn } = createColumns();
  const covered = () => top() !== undefined;

  const [widths, setWidths] = createSignal({
    header: 0,
    brand: 0,
    views: 0,
    actions: 0,
    rem: 16,
  });
  const width = (element: HTMLElement | undefined) => element?.offsetWidth ?? 0;
  createResizeObserver(
    () => [root(), brand(), views(), actions()],
    () =>
      setWidths({
        header: width(root()),
        brand: width(brand()),
        views: width(views()),
        actions: width(actions()),
        rem: parseFloat(getComputedStyle(document.documentElement).fontSize),
      }),
  );
  const short = createMediaQuery(QUERIES.short);
  const oneRow = createMemo(() => fitsOneRow({ ...widths(), short: short() }));

  followFocus();
  onSettled(watchPresses);
  createEffect(parts, (there) => there?.helpKeys());

  return (
    <WordsContext value={() => WORDS[props.locale]}>
      <ShellContext
        value={{
          views,
          viewsScroller,
          main,
          aside,
          covers,
          top,
          createCover,
          createColumn,
        }}
      >
        <div
          ref={setRoot}
          class={[
            "relative isolate grid h-dvh overflow-clip pt-(--safe-top) text-sm [--safe-top:env(safe-area-inset-top,0px)] [grid-template:'brand_actions'_auto_'content_content'_minmax(0,1fr)_'views_views'_auto_/_minmax(0,1fr)_minmax(0,max-content)]",
            // On paper always two: its width is not known before.
            oneRow()
              ? "compact:[grid-template:'brand_views_actions'_auto_'content_content_content'_minmax(0,1fr)_/_minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)] compact:print:[grid-template:'brand_._actions'_auto_'views_views_views'_auto_'content_content_content'_minmax(0,1fr)_/_minmax(0,max-content)_minmax(0,1fr)_max-content]"
              : "compact:[grid-template:'brand_._actions'_auto_'views_views_views'_auto_'content_content_content'_minmax(0,1fr)_/_minmax(0,max-content)_minmax(0,1fr)_minmax(0,max-content)]",
            "supports-[-webkit-touch-callout:none]:[@media(display-mode:standalone)]:[@media(height>=600px),(orientation:portrait)]:[--safe-top:calc(env(safe-area-inset-top,0px)+2px)]",
          ]}
        >
          <header class="contents" inert={covered() && !hasEditor()}>
            <h1 class="sr-only">{props.title}</h1>
            <div
              ref={setBrand}
              class="isolate flex h-14 min-w-0 items-center gap-2 pr-4 pl-[max(1rem,env(safe-area-inset-left))] [grid-area:brand] short:h-12 compact:pr-0 compact:pl-[max(1.5rem,env(safe-area-inset-left))]"
            >
              {props.brand}
            </div>
            <div
              class={[
                BOTTOM_BAR,
                "isolate flex min-w-0 items-center [grid-area:views]",
                "narrow:border-t narrow:pt-4 narrow:pr-[max(1rem,env(safe-area-inset-right))] narrow:pb-[max(1rem,env(safe-area-inset-bottom))] narrow:pl-[max(1rem,env(safe-area-inset-left))] narrow:has-[>*>:empty]:hidden",
                oneRow()
                  ? "compact:pr-4 compact:print:h-12 compact:print:px-6 compact:print:pb-2"
                  : "compact:h-12 compact:pr-[max(1.5rem,env(safe-area-inset-right))] compact:pb-2 compact:pl-[max(1.5rem,env(safe-area-inset-left))]",
              ]}
            >
              <Show when={oneRow() && widths().views}>
                <div class="mx-4 hidden h-6 w-px shrink-0 bg-border compact:block compact:print:hidden" />
              </Show>
              <div
                ref={setViewsScroller}
                class="flex min-w-0 flex-1 items-center self-stretch compact:-mx-1 compact:overflow-x-auto compact:px-1 compact:[scrollbar-width:none]"
              >
                <div
                  ref={setViews}
                  class="flex w-full flex-col gap-3 compact:w-max compact:shrink-0 compact:flex-row compact:items-center compact:gap-4"
                />
              </div>
            </div>
            <div
              ref={setActions}
              class="isolate flex min-w-0 items-center gap-2 pr-[max(0.5rem,env(safe-area-inset-right)-0.5rem)] [grid-area:actions] -ml-1 overflow-x-auto pl-1 [scrollbar-width:none] compact:pr-[max(1rem,env(safe-area-inset-right)-0.5rem)]"
            >
              {props.actions}
            </div>
          </header>
          <div class="flex min-h-0 border-t [grid-area:content]">
            <div class="flex min-w-0 flex-1 overflow-clip">
              <main
                ref={setMain}
                inert={covered() && !hasEditor()}
                class="relative isolate flex min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
              >
                {props.children}
              </main>
            </div>
            <div
              ref={setAside}
              data-vt="panel"
              class="flex max-w-1/2 shrink-0 empty:hidden"
            />
          </div>
          <div ref={setCovers} class="contents" />
          {/* iOS blurs the top of an installed app unless a fixed box over 10px high has one colour
            there. It finds the box by a hit test. */}
          <div
            aria-hidden="true"
            class="fixed inset-x-0 top-0 hidden h-[calc(env(safe-area-inset-top)+12px)] bg-background supports-[-webkit-touch-callout:none]:[@media(display-mode:standalone)]:[@media(height>=600px),(orientation:portrait)]:block"
            style={{
              "z-index": covered() && top()?.as !== "page" ? 0 : 2 ** 31 - 1,
            }}
          />
        </div>
        <Dynamic component={parts()?.Toasters} />
        {/* A toast offers it, but not where the toasts themselves are what is lost. */}
        <Show when={lost() && !parts()}>
          {/* No `Button`: with it come 11 kB that the first picture does without. */}
          <div role="alert">
            <button
              type="button"
              class="fixed inset-x-0 bottom-24 mx-auto w-fit rounded-md bg-primary px-4 py-2 text-primary-foreground"
              onClick={() => location.reload()}
            >
              {WORDS[props.locale].reload}
            </button>
          </div>
        </Show>
      </ShellContext>
    </WordsContext>
  );
}
