import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  Show,
} from "solid-js";

import { followPointer } from "~/components/bench/dragging";
import { createPaper } from "~/components/canvas/create-paper";
import { begin, type Paper } from "~/components/canvas/paper";
import { Picture } from "~/components/canvas/picture";
import { widthOf } from "~/components/canvas/text";
import { clamp } from "~/lib/clamp";
import { areasOf } from "~/lib/map/areas";
import {
  type Axes,
  axesOf,
  type Pair,
  settingsAt,
  stepped,
} from "~/lib/map/axes";
import {
  type Cells,
  computeCells,
  isSameJob,
  type Job,
  jobOf,
  NOT_SIMULATED,
} from "~/lib/map/cells";
import type { Settings } from "~/lib/parameters";
import { withoutSubscripts } from "~/lib/subscripts";
import { EFFECTS } from "~/lib/texts/effects";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

import { AxisLine, titleOf } from "./axis-line";
import { drawCells, drawNames } from "./draw";
import { beside, LEAST, type Name, namesOf } from "./names";

/** A map that is there sooner has no veil before: it would only flicker. */
const SOON = 150;

type EffectMap = Job & { cells: Cells };

/** The last map that is finished, and whether one waits for the next */
function createCells(job: () => Job) {
  const [map, setMap] = createSignal<EffectMap>();
  const [isLate, setLate] = createSignal(false);
  let veil: ReturnType<typeof setTimeout> | undefined;
  const lift = () => {
    clearTimeout(veil);
    veil = undefined;
  };
  createEffect(job, (job) => {
    veil ??= setTimeout(() => setLate(true), SOON);
    return computeCells(job, (cells) => {
      lift();
      setLate(false);
      setMap({ ...job, cells });
    });
  });
  onCleanup(lift);
  return { map, isLate };
}

/** They stand where they were as long as the point lets them. */
function createNames(
  paper: () => Paper | undefined,
  map: () => EffectMap | undefined,
  point: () => readonly number[],
) {
  const placed = createMemo((): readonly Name[] => {
    const [on, shown] = [paper(), map()];
    if (!on || !shown) return [];
    const nameOf = (name: string) =>
      name === NOT_SIMULATED
        ? text("mapForbidden")
        : inLanguage(EFFECTS[shown.simulation][name].title);
    return namesOf(
      areasOf(shown.cells, LEAST),
      (area) => {
        const name = nameOf(area.case);
        return { text: name, width: widthOf(on, name, "name") };
      },
      on,
    );
  });
  const names = createMemo<{ from: readonly Name[]; all: readonly Name[] }>(
    (last) => {
      const from = placed();
      const before = last?.from === from ? last : { from, all: from };
      const { width = 0, height = 0 } = paper() ?? {};
      const [across, up] = point();
      const all = beside(before.all, {
        x: across * width,
        y: (1 - up) * height,
      });
      return all === before.all ? before : { from, all };
    },
  );
  return () => names().all;
}

type Move = (axes: Axes, settings: Settings) => Settings;
const along =
  (axis: 0 | 1, direction: 1 | -1, count?: number): Move =>
  (axes, settings) =>
    stepped(axes[axis], settings, direction, count);
const toEnd =
  (share: 0 | 1): Move =>
  ([x], settings) =>
    x.set(settings, x.scale.valueAt(share));

/** Those of a slider that have no axis move it along x, which its value tells. */
const KEYS: Readonly<Record<string, Move>> = {
  ArrowLeft: along(0, -1),
  ArrowRight: along(0, 1),
  ArrowDown: along(1, -1),
  ArrowUp: along(1, 1),
  PageDown: along(0, -1, 10),
  PageUp: along(0, 1, 10),
  Home: toEnd(0),
  End: toEnd(1),
};

/** Which effect holds where over two parameters; its point stands at the settings and moves them. */
export function EffectsMap(props: { pair: Pair }) {
  const app = useApp();
  const job = createMemo(
    () =>
      jobOf(app.simulation(), props.pair, app.settings(), app.constants.all()),
    { equals: isSameJob },
  );
  const { map, isLate } = createCells(job);

  const axes = createMemo(() => {
    const { simulation, pair, settings, constants } = job();
    return axesOf(simulation, pair, settings, constants);
  });
  /** Shares from the lower left */
  const point = createMemo(() =>
    axes().map(({ scale, read }) => clamp(scale.shareOf(read(app.settings())))),
  );

  const [sheet, setSheet] = createSignal<HTMLCanvasElement>();
  const paper = createPaper(sheet);
  const names = createNames(paper, map, point);
  createEffect(
    () => ({ on: paper(), all: names() }),
    ({ on, all }) => {
      if (!on) return;
      begin(on);
      drawNames(on, all);
    },
  );

  let handle!: HTMLDivElement;
  const moveTo = (event: PointerEvent & { currentTarget: HTMLElement }) => {
    const { left, top, width, height } =
      event.currentTarget.getBoundingClientRect();
    app.change(
      settingsAt<Settings>(axes(), app.settings(), [
        clamp((event.clientX - left) / width),
        1 - clamp((event.clientY - top) / height),
      ]),
    );
  };
  const leads = followPointer({
    onPress: (event) => {
      handle.focus({ preventScroll: true });
      moveTo(event);
    },
    onMove: moveTo,
  });
  const step = (event: KeyboardEvent) => {
    const move = KEYS[event.key];
    if (!move || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    app.change(move(axes(), app.settings()));
  };

  const values = () =>
    axes().map((axis) => axis.written(axis.read(app.settings()), language()));
  const description = () =>
    text("mapDescription", {
      x: titleOf(axes()[0]),
      y: titleOf(axes()[1]),
      state: inLanguage(EFFECTS[app.simulation()][app.effect()].title),
    });
  const percent = (share: number) => `${100 * share}%`;

  return (
    <div class="effects-map grid grid-cols-[1rem_minmax(0,1fr)] gap-1 pt-7">
      <AxisLine axis={axes()[1]} paper={paper()} isUpright />
      <div
        class="@container relative aspect-[1/0.85] max-h-[420px] min-h-[220px] w-full touch-none rounded-lg bg-card outline outline-border select-none"
        {...leads}
        // Else the press would take the focus from the point again.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div class="absolute inset-0 overflow-hidden rounded-[inherit]">
          <Picture
            label={withoutSubscripts(description())}
            shows={map()}
            draw={(paper, map) => map && drawCells(paper, map)}
          />
          <canvas
            ref={setSheet}
            aria-hidden="true"
            class="absolute top-0 left-0"
          />
          <Show when={isLate()}>
            <div class="absolute inset-0 animate-pulse bg-muted/30" />
          </Show>
        </div>
        <div
          class="absolute -top-7 left-0 [translate:clamp(0px,var(--x)-50%,100cqw-100%)] rounded-full bg-red px-2 py-0.5 font-mono text-xs whitespace-nowrap text-red-foreground"
          style={{ "--x": `${100 * point()[0]}cqw` }}
        >
          {values()[0]}
        </div>
        <div
          ref={handle}
          role="slider"
          tabindex={0}
          aria-label={text("mapPoint")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(1000 * point()[0]) / 10}
          aria-valuetext={withoutSubscripts(
            axes()
              .map((axis, i) => `${axis.name(language())} ${values()[i]}`)
              .join(", "),
          )}
          class="absolute size-4 -translate-1/2 rounded-full border-2 border-card bg-red forced-color-adjust-none outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          style={{ left: percent(point()[0]), top: percent(1 - point()[1]) }}
          onKeyDown={step}
        />
      </div>
      <div class="col-start-2">
        <AxisLine axis={axes()[0]} paper={paper()} />
      </div>
    </div>
  );
}
