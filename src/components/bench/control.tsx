import { Dynamic } from "@solidjs/web";
import { type Component, Show } from "solid-js";

import { Tex } from "~/components/formula";
import type { Parameter } from "~/lib/parameters";
import { cn } from "~/lib/utils";

import { createParameter, ParameterField, ParameterTrack } from "./parameter";
import { Whole } from "./whole";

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
}) {
  const shown = createParameter(() => props.parameter);
  return (
    <div class="@container isolate min-w-0">
      <div
        class={[
          "flex h-6 items-center gap-1.5 text-sm",
          props.isCentred && "justify-center",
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
        <Show
          when={props.title}
          fallback={
            <Whole
              class={cn(
                "font-medium",
                !props.isCentred && "flex-1",
                !props.swatch && "@max-[9.5rem]:hidden",
              )}
            >
              {shown.name()}
            </Whole>
          }
        >
          {(title) => (
            <span class="flex min-w-0 flex-1">
              <Dynamic component={title()} />
            </span>
          )}
        </Show>
        <Show when={!props.isIdle}>
          <span
            class={["text-sm", props.swatch && "hidden @[9.5rem]:inline"]}
            aria-hidden="true"
          >
            <Tex tex={shown.symbol()} />
          </span>
          <ParameterField parameter={props.parameter} />
        </Show>
      </div>
      <Show when={!props.isIdle}>
        <ParameterTrack parameter={props.parameter} />
      </Show>
    </div>
  );
}
