// ohmtools/design: solid/src/components/ohmtools/views.tsx (copied by `ohmtools-design add`, do not edit)
import { createResizeObserver } from "@solid-primitives/resize-observer";
import type { JSX } from "@solidjs/web";
import {
  createEffect,
  createMemo,
  createSignal,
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

const showPicked = (list: HTMLElement | undefined) =>
  list
    ?.querySelector("[aria-selected=true]")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });

/** The views of an app as tabs: in the header, on phones in the bar at the bottom */
export function Views(props: {
  /** What the tabs switch, for screen readers */
  label: string;
  views: View[];
  value: string;
  onValueChange: (value: string) => void;
}) {
  const { main, viewsScroller } = useContext(ShellContext);
  const [list, setList] = createSignal<HTMLElement>();
  const order = createMemo(() => props.views.map(({ value }) => value));

  createResizeObserver(
    () => [list(), viewsScroller()],
    () => showPicked(list()),
  );
  createEffect(
    () => ({ picked: props.value, order: order(), list: list(), main: main() }),
    ({ picked, order, list, main }, before) => {
      if (!before || before.picked === picked) return;
      showPicked(list);
      const goesRight = order.indexOf(picked) > order.indexOf(before.picked);
      if (main) slideIn(main, goesRight ? 1 : -1, { distance: 48 });
    },
  );

  return (
    <ViewControls>
      <Tabs value={props.value} onValueChange={props.onValueChange}>
        <TabsList
          ref={setList}
          aria-label={props.label}
          class="narrow:grid narrow:h-10 narrow:w-full narrow:auto-cols-[minmax(0,auto)] narrow:grid-flow-col narrow:justify-stretch"
        >
          <For each={props.views} keyed={(view) => view.value}>
            {(view) => {
              const label = untrack(() => view().label);
              return (
                <TabsTrigger
                  value={view().value}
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
