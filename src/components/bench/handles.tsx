import { For, Show } from "solid-js";

import type { Values } from "~/lib/parameters";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { BENCHES, isThere, type Regions, type Width } from "./benches";
import { followPointer, placeAfterPull } from "./dragging";
import { createParameter } from "./parameter";
import { useSimulation } from "./simulation";
import { createSlider } from "./slider";

/** Over the device, on the edges of its regions */
export function Handles(props: { regions: Regions }) {
  const app = useApp();
  return (
    <div class="bench-handles pointer-events-none absolute inset-0">
      <For each={BENCHES[useSimulation()].widths}>
        {(width) => (
          <Show when={isThere(width.parameter, app.settings() as Values)}>
            <Handle width={width} regions={props.regions} />
          </Show>
        )}
      </For>
    </div>
  );
}

function Handle(props: { width: Width; regions: Regions }) {
  const shown = createParameter(() => props.width.parameter);
  const slider = createSlider({
    get value() {
      return shown.value();
    },
    get scale() {
      return shown.scale();
    },
    get written() {
      return shown.written();
    },
    onChange: shown.set,
  });
  let from = { x: 0, place: 0 };
  const pull = followPointer({
    onPress: ({ clientX }) => {
      from = { x: clientX, place: slider.place() };
    },
    onMove: ({ clientX, currentTarget }) => {
      const by = (clientX - from.x) * props.width.outwards;
      const { clientWidth } = currentTarget.parentElement!;
      slider.moveTo(placeAfterPull(from.place, by, clientWidth));
    },
  });
  return (
    <div
      {...slider.attributes}
      {...pull}
      aria-label={text("drag", { name: shown.name() })}
      class={["bench-handle select-none", props.width.isStrong && "is-strong"]}
      style={{ "--edge": props.width.edgeOf(props.regions) }}
    >
      <div class="bench-handle-bar" />
    </div>
  );
}
