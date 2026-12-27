import { createSignal, For } from "solid-js";

import { Track } from "~/components/bench/track";
import { ValueField } from "~/components/bench/value-field";
import { levelsOf } from "~/lib/atoms";
import { toTypeOver } from "~/lib/numbers";
import { scaleFrom } from "~/lib/scales";
import { readValue } from "~/lib/typing";
import { text } from "~/state/language";

const SCALE = scaleFrom({ min: 0, max: 1, step: 0.01, scale: "linear" });
const PERCENT = { unit: "%", factor: 0.01 };
const COLOURS = ["stroke-kind-ue-border", "stroke-kind-pr-border"] as const;

function nameOf(name: ReturnType<typeof levelsOf>[number]["name"]) {
  if (name === "conductionBand") return text("guideConductionBand");
  return name === "valenceBand" ? text("guideValenceBand") : name;
}

/** How the levels of single atoms become bands: a sketch with the distance to try out */
export function Atoms(props: { name: string; height: number }) {
  const [distance, setDistance] = createSignal(0.15);
  const written = () => `${Math.round(distance() * 100)} %`;
  return (
    <div class="rounded-lg border bg-card p-3">
      <svg
        role="img"
        aria-label={props.name}
        viewBox={`0 0 260 ${props.height + 14}`}
        class="mx-auto block w-[260px] max-w-full fill-foreground text-[11px]"
      >
        <For each={levelsOf(distance(), props.height)} keyed={false}>
          {(bundle, i) => (
            <>
              <text x="10" y={bundle().level + 4} class="tabular-nums">
                {nameOf(bundle().name)}
              </text>
              <For each={bundle().lines} keyed={false}>
                {(y) => (
                  <line
                    x1="110"
                    x2="250"
                    y1={y()}
                    y2={y()}
                    class={COLOURS[i]}
                    stroke-opacity="0.8"
                  />
                )}
              </For>
            </>
          )}
        </For>
        <text y="9" class="fill-muted-foreground">
          {text("guideEnergy")}
        </text>
        <text
          x="260"
          y={props.height + 11}
          text-anchor="end"
          class="fill-muted-foreground"
        >
          {text("guideStates")}
        </text>
      </svg>
      <div class="isolate mt-2 flex h-6 items-center justify-between gap-2">
        <span class="font-medium">{text("guideAtomDistance")}</span>
        <ValueField
          name={text("guideAtomDistance")}
          written={written()}
          typed={toTypeOver(distance() * 100)}
          range={text("range", { min: "0 %", max: "100 %" })}
          onType={(typed) => {
            const value = readValue(typed, PERCENT);
            if (value === null) return "notANumber";
            if (value < 0 || value > 1) return "outOfRange";
            setDistance(value);
            return undefined;
          }}
          remember={() => {
            const before = distance();
            return () => setDistance(before);
          }}
        />
      </div>
      <Track
        name={text("guideAtomDistance")}
        value={distance()}
        scale={SCALE}
        written={written()}
        onChange={setDistance}
      />
    </div>
  );
}
