// ohmtools/design: shadcn/src/components/ui/tabs.tsx (copied by `ohmtools-design add`, do not edit)
import * as React from "react";
import { flushSync } from "react-dom";
import { Tabs as TabsPrimitive } from "@base-ui/react/tabs";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

function Tabs({ className, orientation = "horizontal", ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      data-orientation={orientation}
      // shadcn's only styles with it; Base UI needs it for the up and down keys.
      orientation={orientation}
      className={cn("gap-2 group/tabs flex data-horizontal:flex-col", className)}
      {...props}
    />
  );
}

const tabsListVariants = cva(
  // `not-data-vertical:` asks the list itself, shadcn's `group-data-horizontal/tabs:` also tabs
  // around it that lie the other way. `data-horizontal:` would win over an app's `sm:h-*`.
  "rounded-lg p-[3px] not-data-vertical:h-9 data-[variant=line]:rounded-none group/tabs-list inline-flex w-fit items-center justify-center text-muted-foreground not-data-horizontal:h-fit not-data-horizontal:flex-col",
  {
    variants: {
      variant: {
        default: "bg-muted",
        line: "gap-1 bg-transparent",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

function TabsList({
  ref: appRef,
  className,
  variant = "default",
  children,
  ...props
}: TabsPrimitive.List.Props & VariantProps<typeof tabsListVariants>) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useImperativeHandle(appRef, () => ref.current!, []);
  // Measured here: Base UI's `Tabs.Indicator` put 3 KB gzip into the first load.
  const [active, setActive] = React.useState<{
    left: number;
    top: number;
    width: number;
    height?: number;
    // Only then it glides. After a change of the layout it is in place at once, or it would stick
    // out of a list that got narrower.
    picked: boolean;
  } | null>(null);
  React.useLayoutEffect(() => {
    const list = ref.current;
    if (!list || variant !== "default") return;
    const measure = (picked: boolean) => {
      const tab = list.querySelector<HTMLElement>("[data-slot=tabs-trigger][data-active]");
      if (!tab) return setActive(null);
      const vertical = list.dataset.orientation === "vertical";
      const left = tab.offsetLeft;
      const top = vertical ? tab.offsetTop : 0;
      const width = tab.offsetWidth;
      const height = vertical ? tab.offsetHeight : undefined;
      setActive((shown) =>
        shown?.left === left &&
        shown.top === top &&
        shown.width === width &&
        shown.height === height
          ? shown
          : { left, top, width, height, picked },
      );
    };
    measure(false);
    const sizes = new ResizeObserver(() => flushSync(() => measure(false)));
    const observeTabs = () => {
      const tabs = list.querySelectorAll(":scope > :not([data-slot=tabs-indicator])");
      for (const tab of tabs) sizes.observe(tab);
    };
    sizes.observe(list);
    observeTabs();
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => record.type === "childList")) observeTabs();
      if (records.some((record) => record.type === "attributes")) measure(true);
      else flushSync(() => measure(false));
    });
    mutations.observe(list, {
      subtree: true,
      childList: true,
      attributeFilter: ["data-active"],
    });
    return () => {
      mutations.disconnect();
      sizes.disconnect();
    };
  }, [variant]);
  return (
    <TabsPrimitive.List
      ref={ref}
      data-slot="tabs-list"
      data-variant={variant}
      className={cn(tabsListVariants({ variant }), "relative", className)}
      {...props}
    >
      {/* Before the tabs, so it paints under them. */}
      {variant === "default" && active && (
        <span
          aria-hidden
          data-slot="tabs-indicator"
          className={cn(
            "absolute left-0 rounded-md border border-transparent bg-background shadow-sm dark:border-input dark:bg-input/30",
            active.height === undefined ? "top-[3px] bottom-[4px]" : "top-0",
            active.picked &&
              "transition-[translate,width,height] duration-560 ease-[cubic-bezier(0.2,0,0,1)]",
          )}
          style={{
            width: active.width,
            height: active.height,
            translate: `${active.left}px ${active.top}px`,
          }}
        />
      )}
      {children}
    </TabsPrimitive.List>
  );
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "gap-1.5 rounded-md border border-transparent px-2 py-1 text-sm font-medium group-data-[variant=line]/tabs-list:data-active:shadow-none [&_svg:not([class*='size-'])]:size-4 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center whitespace-nowrap text-foreground/60 transition-all not-data-horizontal:w-full not-data-horizontal:justify-start hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 dark:text-muted-foreground dark:hover:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0",
        "group-data-[variant=line]/tabs-list:bg-transparent group-data-[variant=line]/tabs-list:data-active:bg-transparent dark:group-data-[variant=line]/tabs-list:data-active:border-transparent dark:group-data-[variant=line]/tabs-list:data-active:bg-transparent",
        // The active tab has no ground or edge of its own: those are the indicator's.
        "data-active:text-foreground dark:data-active:text-foreground",
        "after:absolute after:bg-foreground after:opacity-0 after:transition-opacity not-data-vertical:after:inset-x-0 not-data-vertical:after:bottom-[-5px] not-data-vertical:after:h-0.5 not-data-horizontal:after:inset-y-0 not-data-horizontal:after:-right-1 not-data-horizontal:after:w-0.5 group-data-[variant=line]/tabs-list:data-active:after:opacity-100",
        className,
      )}
      {...props}
    />
  );
}

function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn("text-sm flex-1 outline-none", className)}
      {...props}
    />
  );
}

export { Tabs, TabsList, TabsTrigger, TabsContent, tabsListVariants };
