import { Dynamic } from "@solidjs/web";
import { type Component, Match, Show, Switch } from "solid-js";

import { Tex } from "~/components/formula";
import type { Parameter } from "~/lib/parameters";
import { cn } from "~/lib/utils";

import { createParameter, ParameterField, ParameterTrack } from "./parameter";
import { Whole } from "./whole";

/** One line high: what does not fit beside the value wraps into a line above it, out of sight. */
const VALUE_IN_SIGHT = "flex-wrap-reverse content-end justify-center";

/** A slider with its name, its symbol and its value in the line above */
export function Control(props: {
  parameter: Parameter;
  /** Colour of the region that it dopes */
  swatch?: "n" | "p" | undefined;
  /** In place of the name */
  title?: Component | undefined;
  /** Nothing to set: only the title is left. */
  isIdle?: boolean;
  isCentred?: boolean;
  /** Default true */
  hasSymbol?: boolean;
}) {
  const shown = createParameter(() => props.parameter);
  const Symbol = () => (
    <span aria-hidden="true">
      <Tex tex={shown.symbol()} />
    </span>
  );
  return (
    <div class="@container isolate min-w-0">
      <div
        class={[
          // A new value lays out this line and not the bench.
          "flex h-6 items-center gap-x-1.5 text-sm contain-size contain-layout",
          props.isCentred && `${VALUE_IN_SIGHT} [clip-path:inset(-4px)]`,
        ]}
      >
        <Show when={props.swatch}>
          {(swatch) => (
            <span
              class={[
                "size-2.5 shrink-0 rounded-[3px] border-[1.5px] forced-color-adjust-none",
                swatch() === "n"
                  ? "border-kind-ue-border bg-kind-ue"
                  : "border-kind-pr-border bg-kind-pr",
              ]}
            />
          )}
        </Show>
        <Switch
          fallback={
            <Whole
              class={cn(
                "flex-1 font-medium",
                !props.swatch && "@max-[9.5rem]:hidden",
              )}
            >
              {shown.name()}
            </Whole>
          }
        >
          <Match when={props.title}>
            {(title) => <Dynamic component={title()} />}
          </Match>
          <Match when={props.isCentred}>
            <span class="font-medium whitespace-nowrap">{shown.name()}</span>
          </Match>
        </Switch>
        <Show when={!props.isIdle}>
          {/* A title is a button and stays: there the symbol gives way. */}
          <Show when={props.title && props.hasSymbol !== false}>
            <Whole class="flex-1 justify-end">
              <Symbol />
            </Whole>
          </Show>
          <span
            class={[
              "flex items-center gap-1.5",
              props.title && "ml-auto",
              props.isCentred ? `h-6 min-w-0 ${VALUE_IN_SIGHT}` : "shrink-0",
            ]}
          >
            <Show when={!props.title}>
              <span class={props.swatch && "hidden @[9.5rem]:inline"}>
                <Symbol />
              </span>
            </Show>
            <ParameterField parameter={props.parameter} />
          </span>
        </Show>
      </div>
      <Show when={!props.isIdle}>
        <ParameterTrack parameter={props.parameter} />
      </Show>
    </div>
  );
}
