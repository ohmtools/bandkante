import { createMemo, For, Show } from "solid-js";

import { turned } from "~/lib/mirror";
import { hasSameValues, type Parameter } from "~/lib/parameters";
import type { Quantity } from "~/lib/quantities";
import { writtenEnds } from "~/lib/scales";
import { useApp } from "~/state/app";

import { Control } from "./control";
import { useSimulation } from "./simulation";

/** The end at the collector or drain is the right one, so there is its plus. */
const HAS_PLUS_RIGHT: readonly Parameter[] = ["UCE", "UDS"];

/** A voltage in its box, between the signs of the source; the gate has none. */
export function Source(props: { parameter: Parameter; hasSigns: boolean }) {
  const app = useApp();
  const simulation = useSimulation();
  const isPositive = () => {
    const value = app.settings()[props.parameter] as number;
    return turned(props.parameter as Quantity, value, app.settings()) >= 0;
  };
  const hasPlusLeft = () =>
    isPositive() !== HAS_PLUS_RIGHT.includes(props.parameter);
  const ends = createMemo(
    () =>
      writtenEnds(
        simulation,
        props.parameter,
        app.settings(),
        app.constants.all(),
      ),
    { equals: hasSameValues },
  );
  return (
    <div
      data-source=""
      class="@container h-(--source) rounded-lg border border-ring bg-background"
    >
      <div class="flex h-full items-center gap-1 px-2 @[13rem]:gap-2 @[13rem]:px-3">
        <Show when={props.hasSigns}>
          <Sign isPlus={hasPlusLeft()} />
        </Show>
        <div class="min-w-0 flex-1">
          <Control parameter={props.parameter} isCentred />
          <div
            aria-hidden="true"
            class="hidden grid-cols-3 font-mono text-[0.6875rem]/4 text-muted-foreground compact:grid short:hidden"
          >
            <For each={ends()} keyed={false}>
              {(end) => (
                <span class="text-center first:text-left last:text-right">
                  {end()}
                </span>
              )}
            </For>
          </div>
        </div>
        <Show when={props.hasSigns}>
          <Sign isPlus={!hasPlusLeft()} />
        </Show>
      </div>
    </div>
  );
}

const Sign = (props: { isPlus: boolean }) => (
  <span
    aria-hidden="true"
    class="w-4 shrink-0 text-center @max-[7.5rem]:hidden font-mono text-base font-semibold"
  >
    {props.isPlus ? "+" : "−"}
  </span>
);
