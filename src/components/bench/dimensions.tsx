import { createMemo, For, Show } from "solid-js";

import { Computed, Tex } from "~/components/formula";
import { entryOf, hasSameValues } from "~/lib/parameters";
import { useApp } from "~/state/app";

import { BENCHES, type Dimension, isThere, type Regions } from "./benches";
import { ParameterField } from "./parameter";
import { useSimulation } from "./simulation";

/** Below the device a line and a value for each of its widths */
export function Dimensions(props: { regions: Regions }) {
  const app = useApp();
  const all = BENCHES[useSimulation()].dimensions;
  const present = createMemo(
    () => all.filter(({ parameter }) => isThere(parameter, app.settings())),
    { equals: hasSameValues },
  );
  const spans = createMemo(() =>
    present().map(({ spanOf }) => spanOf(props.regions)),
  );
  /** From the end of the one before to its beginning */
  const gapBefore = (i: number) =>
    Math.max(0, (spans()[i]?.u0 ?? 1) - (spans()[i - 1]?.u1 ?? 0));
  return (
    <div class="bench-dimensions @container isolate">
      {/* An item of a grid lays out the whole grid: this one keeps new values to itself.
          A large font grows only until three widths, some 13em and 60px together, fill the row, and a field
          up to about a third of it: then it stays on the screen beside two values. */}
      <div class="relative flex h-full items-end font-mono text-xs contain-size contain-layout [--text-xs:min(0.75rem,calc((100cqw-60px)/13))]">
        <For each={present()}>
          {(dimension, i) => {
            const from = () => spans()[i()].u0;
            const width = () => spans()[i()].u1 - from();
            return (
              <>
                <span
                  class={[
                    "absolute top-1.5 h-px forced-colors:bg-[CanvasText]",
                    dimension.isStrong ? "bg-foreground" : "bg-ring",
                  ]}
                  style={{
                    left: `${100 * from()}%`,
                    width: `${100 * width()}%`,
                  }}
                />
                <span style={{ flex: `${100 * gapBefore(i())} 1 0` }} />
                <span
                  class="flex min-w-max items-center justify-center gap-1.5 px-0.5 whitespace-nowrap [&_input]:w-[min(7rem,36cqw)]"
                  style={{ flex: `${100 * width()} 1 0` }}
                >
                  <Value of={dimension} />
                </span>
              </>
            );
          }}
        </For>
        <span style={{ flex: `${100 * gapBefore(present().length)} 1 0` }} />
      </div>
    </div>
  );
}

function Value(props: { of: Dimension }) {
  const simulation = useSimulation();
  return (
    <>
      <Show when={props.of.parameter}>
        {(parameter) => (
          <>
            <Show when={props.of.hasSymbol}>
              <span
                aria-hidden="true"
                class={props.of.quantity ? "hidden @[22rem]:inline" : ""}
              >
                <Tex tex={entryOf(simulation, parameter()).tex!} />
              </span>
            </Show>
            <ParameterField parameter={parameter()} />
          </>
        )}
      </Show>
      <Show when={props.of.quantity}>
        {(quantity) => (
          <span
            class={
              props.of.parameter
                ? "hidden @[32rem]:flex"
                : "flex @max-[12rem]:hidden"
            }
          >
            <Computed quantity={quantity()} hasSymbol />
          </span>
        )}
      </Show>
    </>
  );
}
