import { type Accessor, createMemo, flush } from "solid-js";

import { afterKey, type Scale } from "~/lib/scales";

export interface Slider {
  value: number;
  scale: Scale;
  /** The value as it is read out: "500 mV" */
  written: string;
  onChange: (value: number) => void;
  /** Keys go from step to step: a value that was typed between them is none. */
  hasOnlySteps?: boolean;
}

/** What a track and a handle share: the attributes of a slider, its place from 0 to 1, its keys */
export function createSlider(props: Slider) {
  const place = createMemo(() => props.scale.shareOf(props.value));

  let isByKey = false;
  /** The last value that no key has set, one of the stops for keys */
  const last: Accessor<number> = createMemo<number>((before) => {
    const { value } = props;
    return isByKey && before !== undefined ? before : value;
  });

  function onKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const { scale, value } = props;
    const from = props.hasOnlySteps ? value : last();
    const next = afterKey(scale, event.key, value, from);
    if (next === undefined) return;
    event.preventDefault();
    isByKey = true;
    props.onChange(next);
    flush();
    isByKey = false;
  }

  return {
    place,
    moveTo: (place: number) => props.onChange(props.scale.valueAt(place)),
    attributes: {
      role: "slider",
      tabindex: 0,
      onKeyDown,
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      get "aria-valuenow"() {
        return Math.round(100 * place());
      },
      get "aria-valuetext"() {
        return props.written;
      },
    },
  } as const;
}
