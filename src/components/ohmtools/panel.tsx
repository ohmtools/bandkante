// ohmtools/design: solid/src/components/ohmtools/panel.tsx (copied by `ohmtools-design add`, do not edit)
import type { JSX } from "@solidjs/web";
import { X } from "@lucide/solid";
import {
  createEffect,
  createMemo,
  createSignal,
  Show,
  useContext,
} from "solid-js";
import { Button } from "~/components/ui/button";
import { createOpening } from "~/lib/ohmtools/opening";
import { widthByKey } from "~/lib/ohmtools/panel-rules";
import type { PanelColumn, WidthRange } from "~/lib/ohmtools/panel-width";
import { createStep } from "~/lib/ohmtools/steps";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { cn } from "~/lib/utils";
import { Cover } from "./cover";
import { PageContent, PageHeader } from "./page";
import { ShellContext } from "./shell-context";

/**
 * Something beside the content that stays open: a column on wide screens, a sheet from the right on
 * compact ones, a page on phones.
 */
export function Panel(props: {
  open: boolean;
  /** The person closes it: the close button, on phones the arrow, back and Esc, a press beside a sheet */
  onClose: () => void;
  title: string;
  /** Where this device remembers the width the person gave the column */
  storageKey: string;
  width?: WidthRange | undefined;
  subtitle?: string | undefined;
  /** Icon buttons at the right of the header */
  actions?: JSX.Element;
  /** Given while the panel shows a sub view: leads back to its main view */
  onBack?: (() => void) | undefined;
  /** Its place among two columns, the oldest is 0. `createPanels` says it. */
  order?: number;
  children: JSX.Element;
}) {
  const words = useContext(WordsContext);
  const step = createStep();
  const opening = createOpening(() => props.open && props.storageKey);
  const isColumn = createMemo(() => step() === "wide");
  const column = useContext(ShellContext).createColumn({
    shown: () => props.open && isColumn(),
    storageKey: () => props.storageKey,
    range: () => props.width,
  });

  return (
    <Cover
      opening={opening()}
      host="aside"
      as={
        ({ narrow: "page", compact: "sheet", wide: "column" } as const)[step()]
      }
      title={props.title}
      onClose={() => props.onClose()}
      onBack={props.onBack && (() => props.onBack?.())}
      width={
        {
          narrow: undefined,
          compact: `min(max(23.75rem, ${column.bounds().initial}px), 100vw - 2rem)`,
          wide: `${column.width()}px`,
        }[step()]
      }
      class={cn(
        "flex flex-col",
        isColumn() &&
          "isolate shrink-0 border-l pr-[env(safe-area-inset-right)]",
        props.order === 0 && "order-first",
      )}
    >
      <Show when={isColumn()}>
        <Edge column={column} />
      </Show>
      <PageHeader
        title={props.title}
        subtitle={props.subtitle}
        onBack={
          step() === "narrow" || props.onBack
            ? () => (props.onBack ?? props.onClose)()
            : undefined
        }
        actions={
          <>
            {props.actions}
            <Show when={step() !== "narrow"}>
              <Button
                variant="ghost"
                size="icon"
                aria-label={words().close}
                onClick={() => props.onClose()}
              >
                <X />
              </Button>
            </Show>
          </>
        }
      />
      <PageContent
        title={props.title}
        of={props.storageKey}
        inSubView={props.onBack !== undefined}
      >
        {props.children}
      </PageContent>
    </Cover>
  );
}

function Edge(props: { column: PanelColumn }) {
  const words = useContext(WordsContext);
  const [dragging, setDragging] = createSignal(false);
  let start = { x: 0, width: 0 };
  createEffect(dragging, (dragging) => {
    if (!dragging) return undefined;
    const { classList } = document.documentElement;
    classList.add("cursor-col-resize", "select-none");
    return () => classList.remove("cursor-col-resize", "select-none");
  });

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={words().width}
      aria-valuemin={props.column.bounds().min}
      aria-valuemax={props.column.bounds().max}
      aria-valuenow={props.column.width()}
      tabindex={0}
      class="group/edge absolute inset-y-0 -left-px z-10 w-2 cursor-col-resize touch-none outline-none select-none pointer-coarse:w-4"
      onPointerDown={(event) => {
        if (event.button !== 0 || dragging()) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start = { x: event.clientX, width: props.column.width() };
        setDragging(true);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId))
          props.column.resize(start.width + start.x - event.clientX);
      }}
      onLostPointerCapture={() => setDragging(false)}
      onDblClick={() => props.column.reset()}
      onKeyDown={(event) => {
        const { min, max } = props.column.bounds();
        const width = widthByKey(event, {
          width: props.column.width(),
          min,
          max,
        });
        if (width === undefined) return;
        event.preventDefault();
        props.column.resize(width);
      }}
    >
      <div
        class={[
          "h-full w-0.5 bg-ring opacity-0 transition-opacity group-hover/edge:opacity-100 group-focus-visible/edge:opacity-100",
          { "opacity-100": dragging() },
        ]}
      />
    </div>
  );
}
