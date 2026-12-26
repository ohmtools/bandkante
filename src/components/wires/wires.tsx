import {
  createMemo,
  createSignal,
  For,
  onSettled,
  Show,
  untrack,
} from "solid-js";

import { placesOf } from "~/lib/places";
import { useApp } from "~/state/app";

import {
  type Current,
  currentsIn,
  speedOf,
  type Stage,
  type Wire,
  wiresOf,
} from "./ways";

import "./wires.css";

/** From one dot to the next, px */
const APART = 24;

/** The way of the dots grows with the time of the particles, from where they were when the currents changed. */
interface Course {
  since: number;
  at: Record<Current, number>;
  speeds: Record<Current, number>;
}

const wayOf = ({ since, at, speeds }: Course, current: Current, time: number) =>
  at[current] + speeds[current] * (time - since);

const ofEach = (value: (current: Current) => number) => ({
  left: value("left"),
  right: value("right"),
  whole: value("whole"),
});

/** From the sources to the device, with dots that run as the current does */
export function Wires() {
  const app = useApp();
  let stage!: HTMLDivElement;
  let device!: HTMLDivElement;
  let sources!: HTMLDivElement;
  const [size, setSize] = createSignal<Omit<Stage, "base"> | null>(null);
  onSettled(() => {
    const observer = new ResizeObserver(() => {
      const { top, width } = stage.getBoundingClientRect();
      const edgesOf = (row: HTMLElement) => {
        const { top: from, bottom: to } = row.getBoundingClientRect();
        return [from - top, to - top] as const;
      };
      setSize(
        width > 0
          ? { width, device: edgesOf(device), sources: edgesOf(sources) }
          : null,
      );
    });
    observer.observe(stage);
    observer.observe(device);
    return () => observer.disconnect();
  });
  const base = createMemo(() => {
    const state = app.moment();
    if (state.simulation !== "bipolar") return 0.5;
    const { u0, u1 } = placesOf(state).regions[2];
    return (u0 + u1) / 2;
  });
  const wires = createMemo(() => {
    const stage = size();
    return stage ? wiresOf(app.simulation(), { ...stage, base: base() }) : [];
  });

  const course = createMemo<Course>((before) => {
    const currents = currentsIn(app.steady());
    const now = untrack(() => app.clock.particles());
    return {
      since: now,
      at: ofEach((current) => (before ? wayOf(before, current, now) : 0)),
      speeds: ofEach((current) => speedOf(currents[current])),
    };
  });

  return (
    <div ref={stage} class="wires" aria-hidden="true">
      <div ref={device} class="wires-device" />
      <div ref={sources} class="wires-sources" />
      <svg class="fill-none">
        <For each={wires()} keyed={false}>
          {(wire) => <Line wire={wire()} course={course()} />}
        </For>
      </svg>
    </div>
  );
}

function Line(props: { wire: Wire; course: Course }) {
  const app = useApp();
  const points = () => props.wire.way.map((point) => point.join()).join(" ");
  const flowing = () => {
    const { current } = props.wire;
    return current && props.course.speeds[current] !== 0 ? current : null;
  };
  return (
    <>
      <polyline points={points()} class="stroke-ring" stroke-width="1.5" />
      <Show when={flowing()}>
        {(current) => (
          <polyline
            points={points()}
            class="stroke-foreground"
            stroke-width="3"
            stroke-linecap="round"
            stroke-dasharray={`1 ${APART - 1}`}
            stroke-dashoffset={
              -wayOf(props.course, current(), app.clock.particles()) % APART
            }
          />
        )}
      </Show>
    </>
  );
}
