import { createMemo } from "solid-js";

import { DEVICES } from "~/lib/devices";
import { limitOf } from "~/lib/limits";
import { isMirrored, turned } from "~/lib/mirror";
import { clean, toTypeOver } from "~/lib/numbers";
import {
  entryOf,
  hasSameValues,
  type Parameter,
  type Values,
} from "~/lib/parameters";
import type { Quantity } from "~/lib/quantities";
import {
  readParameter,
  type Scale,
  scaleOf,
  writtenParameter,
  writtenRange,
} from "~/lib/scales";
import type { SettingsOf, Simulation } from "~/lib/settings";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

import { hasSameScales } from "./same-scales";
import { useSimulation } from "./simulation";
import { Track, type TrackMark } from "./track";
import { ValueField } from "./value-field";

const hasSameMarks = (some: TrackMark[], others: TrackMark[]) =>
  some.length === others.length &&
  some.every((mark, i) => hasSameValues(mark, others[i]));

/** All that the controls of a parameter show, and the way to change it */
export function createParameter(parameter: () => Parameter) {
  const app = useApp();
  const simulation = useSimulation();
  const entry = () => entryOf(simulation, parameter());
  const value = createMemo(
    () => (app.settings() as Values)[parameter()] as number,
  );
  const settings = createMemo(() => app.settings(), { equals: hasSameScales });
  const scale = createMemo(() =>
    scaleOf(simulation, parameter(), settings(), app.constants.all()),
  );
  return {
    value,
    scale,
    name: () => inLanguage(entry().control),
    symbol: () =>
      (isMirrored(settings()) && entry().texMirrored) || entry().tex!,
    written: createMemo(() =>
      writtenParameter(
        simulation,
        parameter(),
        value(),
        settings(),
        language(),
      ),
    ),
    isVoltage: () => entry().modelUnit === "V",
    set: (value: number) => app.change({ [parameter()]: value }),
  };
}

/** Where on the track something begins, but for what lies beyond it or is forbidden */
function createMarks(parameter: () => Parameter, scale: () => Scale) {
  const app = useApp();
  const simulation = useSimulation();
  return createMemo(
    (): TrackMark[] => {
      const { marks = [] } = entryOf(simulation, parameter());
      if (!marks.length) return [];
      const { min, max } = scale();
      const isAllowed = (value: number) =>
        !limitOf(
          simulation,
          { ...app.settings(), [parameter()]: value } as SettingsOf[Simulation],
          app.constants.all(),
        );
      return DEVICES[simulation]
        .marks(app.steady() as never)
        .filter((mark) => mark.parameter === parameter())
        .filter(({ value }) => value >= min && value <= max && isAllowed(value))
        .map(({ name, value }) => ({
          name: inLanguage(marks.find(({ key }) => key === name)!),
          value,
        }));
    },
    { equals: hasSameMarks },
  );
}

export function ParameterTrack(props: {
  parameter: Parameter;
  isVertical?: boolean;
}) {
  const parameter = () => props.parameter;
  const shown = createParameter(parameter);
  const marks = createMarks(parameter, shown.scale);
  return (
    <Track
      name={shown.name()}
      value={shown.value()}
      scale={shown.scale()}
      written={shown.written()}
      onChange={shown.set}
      marks={marks()}
      filledFrom={shown.isVoltage() ? 0.5 : 0}
      isVertical={props.isVertical ?? false}
    />
  );
}

export function ParameterField(props: { parameter: Parameter }) {
  const app = useApp();
  const simulation = useSimulation();
  const shown = createParameter(() => props.parameter);
  const inQuestion = () =>
    [simulation, props.parameter, app.settings(), app.constants.all()] as const;
  const typed = () => {
    const { factor } = entryOf(simulation, props.parameter).field!;
    const real = turned(
      props.parameter as Quantity,
      shown.value(),
      app.settings(),
    );
    return toTypeOver(clean(real / factor));
  };
  const range = () => {
    const { key, ...ends } = writtenRange(...inQuestion());
    return text(key, ends);
  };
  return (
    <ValueField
      name={shown.name()}
      written={shown.written()}
      typed={typed()}
      range={range()}
      onType={(text) => {
        const read = readParameter(text, ...inQuestion());
        if ("error" in read) return read.error;
        shown.set(read.value);
        return undefined;
      }}
      remember={() => {
        const before = shown.value();
        return () => shown.set(before);
      }}
    />
  );
}
