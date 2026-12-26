import { createMemo, For, Show } from "solid-js";

import { SHADOW_TOKENS } from "~/components/canvas/paper";
import { Picture } from "~/components/canvas/picture";
import { placeOfCut } from "~/components/device/cut";
import { Subscripted } from "~/components/formula";
import { LENS_NAMES } from "~/lib/names";
import { readOff, trimmed } from "~/lib/numbers";
import { dotScale } from "~/lib/particles";

import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { language, text } from "~/state/language";

import { drawCarriers, drawLens } from "./draw";
import { pointed } from "./pointed";
import { valuesAt } from "./read-off";

import "./lens.css";

/** What happens in the device at each of its places, with the values at one of them */
export function Lens() {
  const app = useApp();
  const isMosfet = () => app.simulation() === "mosfet";
  const head = createMemo(() => {
    const state = app.moment();
    return state.simulation === "mosfet"
      ? placeOfCut(state.settings.cut)
      : app.readHead();
  });
  const shadows = createMemo(() =>
    app.shadows
      .states()
      .map(({ colour, state }) => ({ colour: SHADOW_TOKENS[colour], state })),
  );
  const shows = createMemo(() => ({
    lens: app.lens(),
    state: app.moment(),
    shadows: shadows(),
    head: head(),
    language: language(),
  }));
  const place = createMemo(() =>
    isMosfet() ? null : (pointed() ?? app.readHead()),
  );
  return (
    <div class="lens relative">
      <div class="relative min-h-0 flex-1 overflow-hidden rounded-lg border bg-card">
        <Show when={app.lens() === "bands"}>
          <Picture
            shows={{
              state: app.moment(),
              shadows: shadows(),
              carriers: app.particles().carriers,
            }}
            draw={drawCarriers}
          />
        </Show>
        <Picture
          label={`${text("lens")}: ${text(LENS_NAMES[app.lens()])}`}
          shows={shows()}
          draw={(paper, { lens, ...view }) => drawLens(paper, lens, view)}
        />
        <Show when={place() !== null}>
          <Values
            at={place()!}
            class={cn(
              "lens-read-off rounded-sm border bg-background px-2 py-0.5",
              place()! >= 0.5 && "is-left",
            )}
          />
        </Show>
      </div>
      <Show when={isMosfet()}>
        <Values at={0} class="lens-below text-muted-foreground" />
      </Show>
      <Show when={app.lens() === "densities"}>
        <PerDot />
      </Show>
    </div>
  );
}

/** "n = 225 cm⁻³ · p = …", which breaks only between two values */
function Values(props: { at: number; class: string }) {
  const app = useApp();
  const values = createMemo(() =>
    valuesAt(app.numbers(), app.lens(), props.at),
  );
  return (
    <p
      class={cn("lens-values font-mono text-xs", props.class)}
      style={{ "--u": props.at }}
    >
      <For each={values()} keyed={false}>
        {(value, i) => (
          <>
            {i > 0 && " "}
            <span class="whitespace-nowrap">
              <Subscripted text={value()[0]} />
              {` = ${readOff(...value())}`}
              {i < values().length - 1 && " ·"}
            </span>
          </>
        )}
      </For>
    </p>
  );
}

const CARRIERS = [
  ["electron", "electronsPer"],
  ["hole", "holesPer"],
] as const;

/** What one dot in the device stands for */
function PerDot() {
  const app = useApp();
  const scale = createMemo(() => {
    const state = app.numbers();
    return state.simulation === "mosfet"
      ? { electron: null, hole: null }
      : dotScale(state);
  });
  return (
    <p class="lens-per-dot font-mono text-xs whitespace-nowrap text-muted-foreground">
      <For each={CARRIERS}>
        {([kind, unit]) => (
          <Show when={scale()[kind]}>
            {(density) => (
              <span>
                {text("perDot", {
                  value: trimmed(density()),
                  carriers: text(unit),
                })}
              </span>
            )}
          </Show>
        )}
      </For>
    </p>
  );
}
