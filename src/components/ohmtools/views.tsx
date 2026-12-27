// ohmtools/design: solid/src/components/ohmtools/views.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createRenderEffect,
  createUniqueId,
  For,
  untrack,
  useContext,
} from "solid-js";
import { Tabs, TabsList, TabsTrigger } from "~/components/ui/tabs";
import { slideIn } from "~/lib/ohmtools/motion";
import { ShellContext } from "./shell-context";
import { ViewControls } from "./view-controls";

export type View = {
  value: string;
  /** A function for more than text. It is called once and says itself which part may be cut (`truncate`). */
  label: string | (() => JSX.Element);
};

/** The views of an app as tabs: in the header, on phones in the bar at the bottom */
export function Views(props: {
  /** What the tabs switch, for screen readers */
  label: string;
  views: readonly View[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { main, viewsScroller } = useContext(ShellContext);
  const id = createUniqueId();
  const content = `${id}-content`;
  const tabOf = (value: string) => `${id}-${encodeURIComponent(value)}`;
  const order = createMemo(() => props.views.map(({ value }) => value));

  // Before every other effect: one of a view may scroll to a place of its own.
  createRenderEffect(
    () => props.value,
    (picked, before) => {
      const element = untrack(main);
      if (element && before !== undefined && before !== picked)
        element.scrollTop = 0;
    },
  );
  createEffect(
    () => ({ picked: props.value, order: order(), main: main() }),
    ({ picked, order, main }, before) => {
      if (!before || before.picked === picked) return;
      const goesRight = order.indexOf(picked) > order.indexOf(before.picked);
      if (main) slideIn(main, goesRight ? 1 : -1, { distance: 48 });
    },
  );

  // The content stays the page's `main`, for the keys that lead there, and bears the picked tab's name.
  createEffect(
    () => ({ main: main(), tab: tabOf(props.value) }),
    ({ main, tab }) => {
      if (!main) return;
      main.id = content;
      main.setAttribute("aria-labelledby", tab);
      return () => {
        main.removeAttribute("id");
        main.removeAttribute("aria-labelledby");
      };
    },
  );

  return (
    <ViewControls>
      <Tabs value={props.value} onValueChange={props.onValueChange}>
        <TabsList
          aria-label={props.label}
          scroller={viewsScroller()}
          class="max-w-none overflow-visible narrow:grid narrow:h-10 pointer-coarse:h-10 narrow:w-full narrow:auto-cols-[minmax(0,auto)] narrow:grid-flow-col narrow:justify-stretch"
        >
          <For each={props.views} keyed={(view) => view.value}>
            {(view) => {
              const label = untrack(() => view().label);
              return (
                <TabsTrigger
                  value={view().value}
                  id={tabOf(view().value)}
                  aria-controls={content}
                  class="scroll-mx-4 narrow:min-w-0"
                >
                  {typeof label === "string" ? (
                    <span class="truncate">{view().label as string}</span>
                  ) : (
                    label()
                  )}
                </TabsTrigger>
              );
            }}
          </For>
        </TabsList>
      </Tabs>
    </ViewControls>
  );
}
