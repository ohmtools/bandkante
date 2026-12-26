import { sourceOf } from "@ui-sdk/core";
import { For } from "solid-js";

import { IconButton } from "~/components/ohmtools/icon-button";
import { centeredToast } from "~/lib/ohmtools/toasts";
import { withoutSubscripts } from "~/lib/subscripts";
import { text } from "~/state/language";

import { followPointer, placeOn } from "./dragging";
import { createSlider, type Slider } from "./slider";

export interface TrackMark {
  name: string;
  value: number;
}

const percent = (share: number) => `${100 * share}%`;

/** A slider, and beside it the places on its track where something begins */
export function Track(
  props: Slider & {
    name: string;
    /** Where the filling begins, 0 to 1 */
    filledFrom?: number;
    isVertical?: boolean;
    marks?: readonly TrackMark[];
  },
) {
  const slider = createSlider(props);
  const { place } = slider;
  let box!: DOMRect;
  const follow = (event: PointerEvent) =>
    slider.moveTo(
      props.isVertical
        ? placeOn(box.bottom - event.clientY, box.height)
        : placeOn(event.clientX - box.left, box.width),
    );
  const press = followPointer({
    onPress(event) {
      // Asked for at every move it would lay out the page twice a frame.
      box = event.currentTarget.getBoundingClientRect();
      follow(event);
    },
    onMove: follow,
  });
  const filled = () => {
    const from = props.filledFrom ?? 0;
    const [start, end] = [
      percent(Math.min(from, place())),
      percent(1 - Math.max(from, place())),
    ];
    return props.isVertical
      ? { bottom: start, top: end }
      : { left: start, right: end };
  };
  const at = (place: number) => ({
    [props.isVertical ? "bottom" : "left"]: percent(place),
  });
  /** Share of the track up to the next mark, which a mark does not cover */
  const roomOf = (mark: TrackMark) => {
    const [here, ...others] = [mark, ...(props.marks ?? [])]
      .filter((one, i) => i === 0 || one.name !== mark.name)
      .map(({ value }) => props.scale.shareOf(value));
    return Math.min(1, ...others.map((other) => Math.abs(other - here)));
  };

  return (
    <div
      data-track=""
      class={[
        "relative contain-size contain-layout",
        props.isVertical ? "h-full w-7" : "h-7 w-full",
      ]}
    >
      <div
        {...slider.attributes}
        {...press}
        aria-label={props.name}
        aria-orientation={props.isVertical ? "vertical" : "horizontal"}
        class={[
          "group absolute inset-0 touch-none outline-offset-2 outline-[CanvasText] select-none forced-colors:focus-visible:outline-2 not-forced-colors:outline-none",
          props.isVertical ? "cursor-ns-resize" : "cursor-ew-resize",
        ]}
      >
        <div
          class={[
            "pointer-events-none absolute rounded-full bg-muted ring-1 ring-border/70 forced-colors:border",
            props.isVertical
              ? "inset-x-[11px] inset-y-2"
              : "inset-x-2 inset-y-[11px]",
          ]}
        >
          <div
            class={[
              "absolute rounded-full bg-foreground forced-colors:bg-[CanvasText]",
              props.isVertical ? "inset-x-0" : "inset-y-0",
            ]}
            style={filled()}
          />
          <div
            class={[
              "absolute size-4 rounded-full border border-foreground bg-white shadow-sm ring-ring/50 group-focus-visible:ring-3",
              props.isVertical
                ? "left-1/2 -translate-x-1/2 translate-y-1/2"
                : "top-1/2 -translate-1/2",
            ]}
            style={at(place())}
          />
        </div>
      </div>
      {/* A button within a slider would not be announced. */}
      <div
        class={[
          "pointer-events-none absolute",
          props.isVertical ? "inset-y-2 left-0" : "inset-x-2 top-0",
        ]}
      >
        <For each={props.marks ?? []} keyed={(mark) => mark.name}>
          {(mark) => (
            <span
              class={[
                "absolute flex",
                props.isVertical
                  ? "max-h-(--room) translate-y-1/2"
                  : "max-w-(--room) -translate-x-1/2",
              ]}
              style={{
                ...at(props.scale.shareOf(mark().value)),
                "--room": percent(roomOf(mark())),
              }}
            >
              <Mark
                name={withoutSubscripts(mark().name)}
                isVertical={props.isVertical ?? false}
                onPress={() => props.onChange(mark().value)}
              />
            </span>
          )}
        </For>
      </div>
    </div>
  );
}

const Mark = (props: {
  name: string;
  isVertical: boolean;
  onPress: () => void;
}) => (
  <IconButton
    name={text("markGoTo", { name: props.name })}
    variant="ghost"
    class={[
      "pointer-events-auto cursor-pointer rounded-xs border-0 hover:bg-transparent dark:hover:bg-transparent",
      props.isVertical
        ? "h-3 min-h-0 w-3 shrink justify-start pointer-coarse:h-7"
        : "h-[7px] w-3 min-w-0 shrink pointer-coarse:w-7",
    ].join(" ")}
    onClick={(event) => {
      props.onPress();
      if (sourceOf() === "touch") tell(props.name, event);
    }}
  >
    <span
      class={[
        "rounded-[1px] bg-foreground forced-colors:bg-[CanvasText]",
        props.isVertical ? "h-0.5 w-[7px]" : "h-[7px] w-0.5",
      ]}
    />
  </IconButton>
);

/** A finger opens no tooltip: the name stands in the half of the screen where the mark is not. */
function tell(name: string, event: MouseEvent) {
  const { top, bottom } = centeredToast;
  const [here, elsewhere] =
    event.clientY > innerHeight / 2 ? [top, bottom] : [bottom, top];
  elsewhere.dismiss("mark");
  here(name, { id: "mark" });
}
