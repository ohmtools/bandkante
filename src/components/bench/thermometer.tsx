import { Show } from "solid-js";

import { trimmed } from "~/lib/numbers";
import { writtenParameter } from "~/lib/scales";
import { useApp } from "~/state/app";
import { language } from "~/state/language";

import { createParameter, ParameterField, ParameterTrack } from "./parameter";
import { useSimulation } from "./simulation";

/** 0 °C in K */
const ICE = 273.15;

/** The temperature: a line with its track, or a tube that stands beside the device */
export function Thermometer(props: { isVertical: boolean }) {
  const app = useApp();
  const simulation = useSimulation();
  const T = createParameter(() => "T");
  const celsius = () => `${trimmed(Math.round(T.value() - ICE), 4)} °C`;
  const end = (value: number) =>
    writtenParameter(simulation, "T", value, app.settings(), language());
  return (
    <div
      class={[
        "@container isolate",
        props.isVertical
          ? "flex min-h-0 flex-1 flex-col items-center"
          : "compact:max-w-52 compact:min-w-34 compact:flex-1 short:max-w-none short:flex-none",
      ]}
    >
      <div
        class={[
          "flex items-center gap-1.5",
          props.isVertical ? "flex-col text-xs text-muted-foreground" : "h-6",
        ]}
      >
        <span class={props.isVertical ? "" : "flex-1 text-sm font-medium"}>
          {T.name()}
        </span>
        <span
          class={[
            "font-mono text-xs whitespace-nowrap text-muted-foreground",
            props.isVertical ? "order-last" : "@max-[11rem]:hidden",
          ]}
        >
          {celsius()}
        </span>
        <ParameterField parameter="T" />
      </div>
      <div
        class={
          props.isVertical
            ? "relative mt-3 flex min-h-18 w-full flex-1 justify-center"
            : ""
        }
      >
        <Show when={props.isVertical}>
          <span class="absolute inset-y-0 w-3 rounded-full border border-ring bg-muted" />
        </Show>
        <ParameterTrack parameter="T" isVertical={props.isVertical} />
        <Show when={props.isVertical}>
          <span
            aria-hidden="true"
            class="absolute inset-y-0 left-[calc(50%+0.875rem)] flex flex-col justify-between font-mono text-xs whitespace-nowrap"
          >
            <span>{end(T.scale().max)}</span>
            <span>{end(T.scale().min)}</span>
          </span>
        </Show>
      </div>
      <Show when={props.isVertical}>
        <span class="mt-1 size-7 shrink-0 rounded-full bg-foreground forced-colors:bg-[CanvasText]" />
      </Show>
    </div>
  );
}
