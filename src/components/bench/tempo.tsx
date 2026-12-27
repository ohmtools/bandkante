import { RotateCcw } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import { createUniqueId, Show } from "solid-js";

import { IconButton } from "~/components/ohmtools/icon-button";
import { Switch } from "~/components/ui/switch";
import { clamp } from "~/lib/clamp";
import { inUnit, trimmed, withUnit, writtenTempo } from "~/lib/numbers";
import { factorOf } from "~/lib/quantities";
import type { Scale } from "~/lib/scales";
import {
  isDefault,
  lasts,
  PARTICLE_FACTORS,
  SLOW_STEPS,
  STEP_SIZES,
  withSlow,
} from "~/lib/time";
import { readValue } from "~/lib/typing";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { scaleOfSteps } from "./step-scale";
import { Track } from "./track";
import { ValueField } from "./value-field";

const SLOW = scaleOfSteps(SLOW_STEPS, { isReversed: true });
const STEP = scaleOfSteps(STEP_SIZES);
const PARTICLES = scaleOfSteps(PARTICLE_FACTORS);

const writtenTime = (seconds: number) => withUnit(seconds, "tau0");
const aboutTime = (seconds: number) => withUnit(seconds, "tau0", 2, trimmed);

/** "1 : 50k", or that it is real time */
export const writtenSlow = (slow: number) =>
  slow === 1 ? text("realTime") : `1 : ${writtenTempo(slow)}`;

/** How fast time passes here: what the button of the speed opens */
export function Tempo() {
  const app = useApp();
  const { tempo } = app;
  const auto = createUniqueId();
  const process = () => lasts(tempo.now(), app.steady().tau);
  const stepIsReal = () => tempo.now().step / tempo.now().slow;
  return (
    <>
      <div class="flex h-9 items-center justify-between">
        <span aria-hidden="true" class="text-base font-semibold">
          {text("speed")}
        </span>
        <Show when={!isDefault(tempo.now(), app.simulation())}>
          <IconButton
            name={text("speedReset")}
            variant="ghost"
            onClick={() => tempo.reset()}
          >
            <RotateCcw />
          </IconButton>
        </Show>
      </div>
      <div class="flex flex-wrap gap-x-8 gap-y-4">
        <Part
          name={text("slowMotion")}
          scale={SLOW}
          value={tempo.now().slow}
          onChange={(slow) => tempo.set(withSlow(tempo.now(), slow))}
          written={writtenSlow(tempo.now().slow)}
          before="1 :"
          inField={writtenTempo(tempo.now().slow)}
          write={writtenTempo}
          factor={1}
        >
          <div class="flex flex-wrap justify-between gap-x-4">
            <p>
              {text("oneSecondHere", {
                real: aboutTime(1 / tempo.now().slow),
              })}
            </p>
            <Show when={process() > 0}>
              <p>{text("processTakes", { time: aboutTime(process()) })}</p>
            </Show>
          </div>
        </Part>
        <Part
          name={text("stepSize")}
          scale={STEP}
          value={tempo.now().step}
          onChange={(step) => tempo.set({ ...tempo.now(), step })}
          written={writtenTime(stepIsReal())}
          inField={writtenTime(stepIsReal())}
          write={(step) => writtenTime(step / tempo.now().slow)}
          unit={inUnit(stepIsReal(), "tau0").unit}
          factor={
            factorOf(inUnit(stepIsReal(), "tau0").unit) * tempo.now().slow
          }
        >
          <p class="flex justify-between">
            <span>{text("inRealTime")}</span>
            <span>
              {text("here", { time: `${trimmed(tempo.now().step)} s` })}
            </span>
          </p>
        </Part>
        <Part
          name={text("particlesAndCurrents")}
          scale={PARTICLES}
          value={tempo.now().particles}
          onChange={(particles) => tempo.set({ ...tempo.now(), particles })}
          written={`${trimmed(tempo.now().particles)}×`}
          inField={`${trimmed(tempo.now().particles)}×`}
          write={(factor) => `${trimmed(factor)}×`}
          factor={1}
        >
          <p class="flex justify-between">
            <span>{text("calmer")}</span>
            <span>{text("faster")}</span>
          </p>
        </Part>
        <label
          for={auto}
          class="flex min-w-[min(100%,11.5rem)] flex-1 items-start gap-2"
        >
          <Switch
            id={auto}
            checked={tempo.now().auto}
            onCheckedChange={(auto) => tempo.set({ ...tempo.now(), auto })}
          />
          <span class="text-sm font-medium">
            {text("autoAdjust")}
            <span class="block text-xs font-normal text-muted-foreground">
              {" "}
              {text("autoAdjustHint")}
            </span>
          </span>
        </label>
      </div>
      <p class="text-xs text-muted-foreground">{text("notToScaleSpeed")}</p>
    </>
  );
}

/** Rounded as the ends are shown */
const ROOM = 1e-3;

function Part(props: {
  name: string;
  scale: Scale;
  value: number;
  onChange: (value: number) => void;
  /** As it is read out */
  written: string;
  /** What stands before the field */
  before?: string;
  inField: string;
  /** Any value as in the field, for the range */
  write: (value: number) => string;
  unit?: string;
  /** What is typed times this is the value. */
  factor: number;
  children: JSX.Element;
}) {
  const { tempo } = useApp();
  /** The unit of the value as the field opened: what is typed must not change it. */
  let opened = { unit: "", factor: 1 };
  function type(typed: string) {
    const value = readValue(typed, opened);
    if (value === null) return "notANumber";
    const { min, max } = props.scale;
    if (value < min * (1 - ROOM) || value > max * (1 + ROOM))
      return "outOfRange";
    props.onChange(clamp(value, min, max));
    return undefined;
  }
  return (
    <div class="isolate min-w-[min(100%,11.5rem)] flex-1">
      <div class="flex h-6 items-center gap-1.5">
        <span class="flex-1 text-sm font-medium">{props.name}</span>
        <span class="font-mono text-xs">{props.before}</span>
        <ValueField
          name={props.name}
          written={props.inField}
          typed={trimmed(props.value / props.factor, 4)}
          range={text("range", {
            min: props.write(props.scale.min),
            max: props.write(props.scale.max),
          })}
          onType={type}
          remember={() => {
            opened = { unit: props.unit ?? "", factor: props.factor };
            const before = tempo.now();
            return () => tempo.set(before);
          }}
        />
      </div>
      <Track
        name={props.name}
        value={props.value}
        scale={props.scale}
        written={props.written}
        onChange={props.onChange}
        hasOnlySteps
      />
      <div class="text-xs text-muted-foreground">{props.children}</div>
    </div>
  );
}
