// ohmtools/design: solid/src/lib/ohmtools/panel-width.ts (copied by `ohmtools-design add`, do not edit)
import { useWindowSize } from "@solid-primitives/resize-observer";
import { createLocalStorage } from "@ui-sdk/core";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
} from "solid-js";
import { createGathered } from "./gathered";
import { type Column, shownWidth, sizedTo, storedWidth } from "./panel-rules";

/** In px at the usual text size. With larger text `initial` and `max` grow along. */
export type WidthRange = {
  /** Default 280, less if `max` is */
  min?: number;
  /** Default 480, more if `min` is */
  max?: number;
  /** Default 340, kept within the range */
  initial?: number;
};

const within = (width: number, min: number, max: number) =>
  Math.max(min, Math.min(width, max));

export function widthBounds({
  min: least,
  max: most,
  initial = 340,
}: WidthRange = {}) {
  const min = least ?? Math.min(280, most ?? 280);
  const max = most ?? Math.max(480, min);
  const { fontSize } = getComputedStyle(document.documentElement);
  // Not less with smaller text, and `min` stays: widths this device remembers go on counting.
  const scale = Math.max(1, parseFloat(fontSize) / 16);
  return {
    min,
    max: Math.round(max * scale),
    initial: Math.round(within(initial, min, max) * scale),
  };
}

function createKeptWidth(key: Accessor<string>) {
  const storage = createMemo(() => createLocalStorage(key()));
  const refused = new Map<string, string | null>();
  const [text, setText] = createSignal(() => {
    const { id, get } = storage();
    return refused.has(id) ? (refused.get(id) ?? null) : get();
  });
  createEffect(storage, ({ subscribe }) => subscribe((text) => setText(text)));
  const width = createMemo(() => storedWidth(text() ?? ""));
  const keep = (width: number | undefined) => {
    const { id, set, remove } = storage();
    const next = width === undefined ? null : String(width);
    refused.delete(id);
    if (next === null ? remove() : set(next)) return;
    refused.set(id, next);
    setText(next);
  };
  return { width, keep };
}

export type ColumnOptions = {
  shown: Accessor<boolean>;
  storageKey: Accessor<string>;
  range: Accessor<WidthRange | undefined>;
};

export type PanelColumn = {
  /** The width shown, in px. In a narrow window or beside another column it may be less than asked for. */
  width: Accessor<number>;
  bounds: Accessor<{ min: number; max: number; initial: number }>;
  /** The person asks for a width; this device remembers what they get. */
  resize: (width: number) => void;
  /** Back to the initial width, which this device does not remember: a later version may have another. */
  reset: () => void;
};

/** The part of a shell that divides half of the window among its columns; `AppShell` calls it once. */
export function createColumns() {
  const windowSize = useWindowSize();
  const room = () => windowSize.width / 2;
  const [columns, addColumn] = createGathered<Column>();
  const [sized, setSized] = createSignal<Column | undefined>((last) =>
    columns().find((one) => one === last),
  );

  const createColumn = ({
    shown,
    storageKey,
    range,
  }: ColumnOptions): PanelColumn => {
    const bounds = createMemo(() => widthBounds(range()));
    const kept = createKeptWidth(storageKey);
    const column: Column = {
      get min() {
        return bounds().min;
      },
      get asks() {
        const { min, max, initial } = bounds();
        return within(kept.width() ?? initial, min, max);
      },
    };
    addColumn(createMemo(() => (shown() ? column : undefined)));
    const other = () => columns().find((one) => one !== column);
    const width = createMemo(() =>
      shownWidth(column, { other: other(), sized: sized(), room: room() }),
    );
    return {
      bounds,
      width,
      resize: (width) => {
        const next = sizedTo(width, bounds(), { other: other(), room: room() });
        setSized(() => column);
        kept.keep(next === bounds().initial ? undefined : next);
      },
      reset: () => kept.keep(undefined),
    };
  };
  return { createColumn };
}
