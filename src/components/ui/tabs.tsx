// ohmtools/design: solid/src/components/ui/tabs.tsx (copied by `ohmtools-design add`, do not edit)
import { createResizeObserver } from "@solid-primitives/resize-observer";
import { type ComponentProps, type JSX } from "@solidjs/web";
import * as TabsPrimitive from "@ui-sdk/solid/tabs";
import {
  createContext,
  createEffect,
  createSignal,
  omit,
  untrack,
  useContext,
} from "solid-js";

import { DURATION_IN, EASE, wantsLessMotion } from "~/lib/ohmtools/motion";
import { cn } from "~/lib/utils";

type TabsProps<Value extends string> = Omit<
  ComponentProps<typeof TabsPrimitive.Tabs<Value>>,
  "class" | "value" | "defaultValue" | "onValueChange" | "orientation"
> & {
  class?: string;
  value: Value;
  onValueChange: (value: Value) => void;
};

const Tabs = <Value extends string>(props: TabsProps<Value>) => (
  <TabsPrimitive.Tabs<Value>
    {...props}
    onValueChange={(value) => value !== null && props.onValueChange(value)}
    class={cn("gap-2 flex min-w-0 flex-col", props.class)}
  />
);

const MarkContext = createContext<(mark: HTMLElement) => void>();

type TabsListProps = Omit<
  ComponentProps<typeof TabsPrimitive.TabsList>,
  "class"
> & {
  class?: string;
  /** What scrolls the tabs, where that is not the list itself */
  scroller?: HTMLElement;
};

/** Keeps the picked tab in sight, as far from the edge as its `scroll-margin` says. */
const TabsList = (props: TabsListProps) => {
  const rest = omit(props, "scroller");
  const [list, setList] = createSignal<HTMLElement>();
  let last: HTMLElement | undefined;
  const showLast = () => {
    const scroller = untrack(() => props.scroller ?? list());
    if (scroller && last?.isConnected) showIn(scroller, last.parentElement!);
  };
  createResizeObserver(() => [list(), props.scroller], showLast);
  const glideTo = (mark: HTMLElement) => {
    const from = last;
    last = mark;
    showLast();
    if (from?.isConnected && !wantsLessMotion()) glide(from, mark);
  };
  return (
    <MarkContext value={glideTo}>
      <TabsPrimitive.TabsList
        {...rest}
        ref={[setList, props.ref]}
        class={cn(
          "isolate rounded-lg p-[3px] h-9 min-h-9 inline-flex w-fit max-w-full items-center justify-center-safe overflow-x-auto [scrollbar-width:none] bg-muted text-muted-foreground",
          props.class,
        )}
      />
    </MarkContext>
  );
};

type TabsTriggerProps = Omit<
  ComponentProps<typeof TabsPrimitive.TabsTab>,
  "class" | "children"
> & {
  class?: string;
  children?: JSX.Element;
};

const TabsTrigger = (props: TabsTriggerProps) => (
  <TabsPrimitive.TabsTab
    {...props}
    class={cn(
      "scroll-mx-[3px] gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-4 relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center whitespace-nowrap text-foreground/60 transition-[color,box-shadow] hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring data-disabled:pointer-events-none data-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
      "data-[selected]:text-foreground dark:data-[selected]:text-foreground",
      props.class,
    )}
  >
    {(tab) => (
      <>
        <Mark picked={tab.selected} />
        {props.children}
      </>
    )}
  </TabsPrimitive.TabsTab>
);

/** The ground of a picked tab, a part of it: UI SDK's `TabsIndicator` glides as well when a label changes */
const Mark = (props: { picked: boolean }) => {
  let mark!: HTMLSpanElement;
  const glideTo = useContext(MarkContext);
  createEffect(
    () => props.picked,
    (picked) => {
      if (picked) glideTo(mark);
    },
  );
  return (
    <span
      ref={mark}
      aria-hidden="true"
      class={cn(
        "absolute -inset-px -z-10 rounded-md border border-transparent",
        props.picked &&
          "bg-background shadow-sm dark:border-input dark:bg-input/30",
      )}
    />
  );
};

/** To the nearest edge, as `scrollIntoView`, which would move what is around the row, too */
function showIn(scroller: HTMLElement, tab: HTMLElement) {
  const { left, right } = tab.getBoundingClientRect();
  const row = scroller.getBoundingClientRect();
  const margin = parseFloat(getComputedStyle(tab).scrollMarginLeft);
  const ways = [0, left - margin - row.left, right + margin - row.right];
  const [, way] = ways.sort((a, b) => a - b);
  if (way) scroller.scrollLeft += way;
}

function glide(from: HTMLElement, to: HTMLElement) {
  const start = from.getBoundingClientRect();
  for (const animation of to.getAnimations()) animation.cancel();
  const end = to.getBoundingClientRect();
  to.animate(
    [{ translate: `${start.x - end.x}px`, width: `${start.width}px` }, {}],
    {
      duration: DURATION_IN,
      easing: EASE,
    },
  );
}

export {
  Tabs,
  TabsList,
  TabsTrigger,
  type TabsListProps,
  type TabsProps,
  type TabsTriggerProps,
};
