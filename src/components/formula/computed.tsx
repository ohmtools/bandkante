import type { JSX } from "@solidjs/web";
import { createMemo, createSignal, lazy, Show } from "solid-js";

import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { shownQuantity } from "~/lib/formulas";
import { untilLoaded } from "~/lib/ohmtools/late";
import type { Quantity } from "~/lib/quantities";
import { withoutSubscripts } from "~/lib/subscripts";
import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { inLanguage, text } from "~/state/language";

import { Tex } from "./tex";

const Explanation = lazy(() => untilLoaded(() => import("./explanation")));

/** The value changes with them, and one wants to see how: `data-track` holds a slider and its marks. */
const isOnSlider = (event?: Event) =>
  event?.type !== "keydown" &&
  event?.target instanceof Element &&
  event.target.closest("[role=slider], [data-track]") !== null;

/** A value of the device in the text, as a button that opens its formula */
export function Computed(props: {
  quantity: Quantity;
  /** "w = 1,46 µm" in place of the value alone */
  hasSymbol?: boolean;
  class?: string;
  /** In place of what it shows itself; its name stays. */
  children?: JSX.Element;
}) {
  const app = useApp();
  const [isOpen, setOpen] = createSignal(false);
  const shown = createMemo(() => shownQuantity(app.numbers(), props.quantity));
  const name = () => inLanguage(shown().name);
  const label = () =>
    props.hasSymbol
      ? `${withoutSubscripts(shown().text)} = ${shown().value}, ${name()}`
      : `${name()}: ${shown().value}`;
  return (
    <PopupPopover
      title={text("formulaFor", { name: name() })}
      titleHidden
      side="top"
      align="end"
      class="compact:w-[min(30rem,calc(100vw-1rem))]"
      open={isOpen()}
      onOpenChange={(open, event) => {
        if (open || !isOnSlider(event)) setOpen(open);
      }}
      trigger={(trigger) => (
        <button
          type="button"
          {...trigger}
          aria-label={label()}
          class={cn(
            "cursor-pointer border-b border-dotted border-ring font-mono whitespace-nowrap outline-none hover:border-foreground focus-visible:rounded-sm focus-visible:ring-[3px] focus-visible:ring-ring/50",
            props.class,
          )}
        >
          {props.children ?? (
            <>
              <Show when={props.hasSymbol}>
                <Tex tex={shown().tex} />
                {" = "}
              </Show>
              {shown().value}
            </>
          )}
        </button>
      )}
    >
      <Explanation quantity={props.quantity} onLeave={() => setOpen(false)} />
    </PopupPopover>
  );
}
