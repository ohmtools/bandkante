import type { JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { explanationOf, type LegendRow, shownQuantity } from "~/lib/formulas";
import type { Quantity } from "~/lib/quantities";
import { writtenReference } from "~/lib/texts/references";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

import { Subscripted } from "./subscripted";
import { Tex } from "./tex";

const KINDS = {
  parameter: "kindParam",
  constant: "kindConst",
  computed: "kindComputed",
} as const;

/** How a value comes about, with the numbers of the settings: in a process the value may still be on its way. */
export default function Explanation(props: {
  quantity: Quantity;
  /** To the settings */
  onLeave: () => void;
}) {
  const app = useApp();
  const explanation = createMemo(() =>
    explanationOf(app.steady(), props.quantity),
  );
  const name = () => shownQuantity(app.steady(), props.quantity).name;
  return (
    <Show when={explanation()}>
      {(explanation) => (
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-baseline justify-between gap-x-4">
            <p class="font-semibold">{inLanguage(name())}</p>
            <p class="shrink-0 font-mono text-xs text-muted-foreground">
              {writtenReference(
                {
                  pages: `p. ${explanation().pages}`,
                  how: explanation().how,
                },
                language(),
              )}
            </p>
          </div>
          <Scrolling>
            <Tex tex={`\\displaystyle ${explanation().tex}`} />
          </Scrolling>
          <div>
            <p class="text-xs text-muted-foreground">{text("substituted")}</p>
            <Scrolling>
              <Tex tex={explanation().filled} />
            </Scrolling>
          </div>
          <div class="flex items-baseline justify-between gap-4 border-t pt-3">
            <span class="text-xs text-muted-foreground">{text("result")}</span>
            <span class="font-mono font-medium">{explanation().result}</span>
          </div>
          <div class="border-t pt-3">
            <p class="mb-1.5 text-xs text-muted-foreground">{text("legend")}</p>
            <ul>
              <For each={explanation().legend} keyed={false}>
                {(row) => (
                  <li class="border-t">
                    <Row
                      row={row()}
                      onOpen={(constant) => {
                        props.onLeave();
                        app.dialog.showConstant(constant);
                      }}
                    />
                  </li>
                )}
              </For>
            </ul>
          </div>
        </div>
      )}
    </Show>
  );
}

/** Wider than the popover it scrolls by itself; the lines of a formula that wraps keep a distance. */
const Scrolling = (props: { children: JSX.Element }) => (
  <div class="overflow-x-auto overflow-y-hidden py-1 [&_.katex-base]:my-0.5">
    {props.children}
  </div>
);

const ROW = "flex w-full flex-wrap items-baseline gap-x-2 py-1.5 text-left";

function Row(props: {
  row: LegendRow;
  onOpen: (constant: NonNullable<LegendRow["constant"]>) => void;
}) {
  const Cells = () => (
    <>
      <span class="w-16 shrink-0">
        <Tex tex={props.row.symbol} />
      </span>
      <span class="flex-1">
        <Subscripted text={inLanguage(props.row.name)} />
        <span class="block text-xs text-muted-foreground">
          {text(KINDS[props.row.kind])}
        </span>
      </span>
      <span class="ml-auto font-mono text-xs">{props.row.value}</span>
    </>
  );
  return (
    <Show
      when={props.row.constant}
      fallback={
        <div class={ROW}>
          <Cells />
        </div>
      }
    >
      {(constant) => (
        <Tooltip>
          <TooltipTrigger
            class={[
              ROW,
              "cursor-pointer rounded-sm outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset",
            ]}
            onClick={() => props.onOpen(constant())}
          >
            <Cells />
          </TooltipTrigger>
          <TooltipContent>{text("openConstant")}</TooltipContent>
        </Tooltip>
      )}
    </Show>
  );
}
