import { createMediaQuery } from "@solid-primitives/media";
import { useGlobalRAF } from "@solid-primitives/raf";
import { createLocalStorage } from "@ui-sdk/core";
import {
  type Accessor,
  createEffect,
  createMemo,
  createSignal,
  untrack,
} from "solid-js";

import type { Constants } from "~/lib/constants";
import type { State } from "~/lib/device";
import { effectOf } from "~/lib/effect";
import type { Settings } from "~/lib/parameters";
import { type Particles, THOUGHT } from "~/lib/particles";
import type { Simulation } from "~/lib/settings";
import { type OfEach, ofEach, temposIn } from "~/lib/storage";
import {
  adjusted,
  after,
  automatic,
  begun,
  currentShown,
  isRunning,
  momentOf,
  pace,
  particlesOf,
  type Run,
  slowOf,
  stepped,
  type Tempo,
  TEMPO,
  withLessMotion,
  withTexts,
} from "~/lib/time";

import { createStored } from "./stored";

/** A tab that was hidden does not jump, s. */
const LONGEST_FRAME = 0.1;

/** At the first visit of the junction, too */
const introduced = createLocalStorage("bandkante:intro");

interface Place {
  simulation: Simulation;
  run: Run;
  tempos: OfEach<Tempo>;
  /** Seconds into the thought experiment, after its end, too; wished until the guide has taken a metal away */
  thought: number | "wished" | null;
  /** Moment and time as they are read, about ten times a second */
  numbers: State;
  t: number;
}

const thoughtAfter = (thought: Place["thought"], seconds: number) =>
  typeof thought === "number" ? thought + seconds : thought;

/** Seconds into it while it stands in place of the device */
const thoughtShown = ({ thought }: Place) =>
  typeof thought === "number" && thought < THOUGHT
    ? Math.max(0, thought)
    : null;

/** What is read stays as it was `before`, until it is its turn again. */
const asRead = (run: Run, before?: Place): Pick<Place, "numbers" | "t"> =>
  before && !run.isForText
    ? { numbers: before.numbers, t: before.t }
    : { numbers: momentOf(run), t: run.t };

export function createTime(options: {
  simulation: Accessor<Simulation>;
  settings: Accessor<Settings>;
  constants: Accessor<Constants>;
  /** Changes begin no process then: a step of the guide shows its own. */
  isPreparing: Accessor<boolean>;
}) {
  const { simulation, settings, constants, isPreparing } = options;
  const stored = createStored("bandkante:tempo", temposIn);
  const lessMotion = createMediaQuery("(prefers-reduced-motion: reduce)");
  const [isPaused, setPaused] = createSignal(false);

  let isNew = introduced.get() !== "true";
  /** Two crystals meet, no metal. */
  const thoughtNow = (thought: Place["thought"]) => {
    if (lessMotion()) return null;
    const { metal } = settings() as { metal?: boolean };
    if (thought === "wished") return metal ? thought : 0;
    return metal === false ? thought : null;
  };

  /** Where frames and steps have led; no signal, for a frame often changes nothing but the particles. */
  let place: Place | undefined;
  /** A change begins at what is shown. Another simulation is there in its steady state. */
  const begin = createMemo((): Place => {
    const shown = simulation();
    const before = place?.simulation === shown ? place : undefined;
    const tempos =
      place?.tempos ?? ofEach((one) => stored.value()[one] ?? TEMPO[one]);
    const last = before && withLessMotion(before.run, lessMotion());
    const next = begun(last, settings(), constants(), {
      simulation: shown,
      lessMotion: lessMotion(),
      tempo: tempos[shown],
    });
    const isChange = last !== undefined && next.change !== last.change;
    // In the pause no frame would bring the texts later.
    const read = untrack(isPaused) ? withTexts(next) : next;
    const run = isChange && isPreparing() ? { ...read, t: Infinity } : read;
    const tempo = isChange
      ? adjusted(tempos[shown], pace(run.change), isRunning(last))
      : tempos[shown];
    const thought = before ? before.thought : isNew ? 0 : null;
    return (place = {
      simulation: shown,
      run,
      tempos: tempo === tempos[shown] ? tempos : { ...tempos, [shown]: tempo },
      thought: thoughtNow(thought),
      ...asRead(run, before),
    });
  });

  const readers: ((place: Place) => void)[] = [];
  /** A signal of its own for each part of the place: a frame wakes only who reads what it has changed. */
  function read<T>(part: (place: Place) => T): Accessor<T> {
    const [value, setValue] = createSignal(() => part(begin()));
    readers.push((place) => void setValue(() => part(place)));
    return value;
  }
  const run = read(({ run }) => run);
  const moment = read(({ run }) => momentOf(run));
  const numbers = read(({ numbers }) => numbers);
  const t = read(({ t }) => t);
  const isUnderWay = read(({ run }) => isRunning(run));
  const current = read(({ run }) => currentShown(run));
  const told = read(({ run: { change } }) =>
    change.tellsCurrent ? change : null,
  );
  const effect = read(({ run }) => effectOf(run));
  const thought = read(thoughtShown);
  const tempo = read(({ tempos, simulation }) => tempos[simulation]);
  const slow = read(({ run, tempos, simulation }) =>
    slowOf(run, tempos[simulation]),
  );

  function move(change: (place: Place) => Partial<Place>) {
    if (!place) return;
    const next = { ...place, ...change(place) };
    const now = (place = { ...next, ...asRead(next.run, place) });
    for (const reader of readers) reader(now);
  }

  let last: number | undefined;
  const [, addFrame, removeFrame] = useGlobalRAF()((time) => {
    const seconds = Math.min(LONGEST_FRAME, (time - (last ?? time)) / 1000);
    last = time;
    move(({ run, simulation, tempos, thought }) => ({
      run: after(run, seconds, tempos[simulation]),
      thought: thoughtAfter(thought, seconds),
    }));
  }, true);
  const moves = createMemo(() => !isPaused() && !lessMotion());
  createEffect(moves, (moves) => {
    if (!moves) return removeFrame();
    last = undefined;
    addFrame();
  });

  let drawn: Run | undefined;
  const particles = createMemo<Particles>(
    (before) => {
      const now = run();
      // A change without a new time: the next frame computes them anyway, before anything is seen.
      const isFrameToCome =
        moves() &&
        now.particles === drawn?.particles &&
        now.change.end.simulation === drawn.change.end.simulation;
      if (before && isFrameToCome) return before;
      drawn = now;
      return particlesOf(now);
    },
    { lazy: true },
  );

  const thinks = createMemo(() => thought() !== null);
  createEffect(thinks, (thinks) => {
    if (!thinks || !isNew) return;
    isNew = false;
    introduced.set("true");
  });

  const chooseTempo = (tempo: Tempo) => {
    move(({ simulation, tempos }) => ({
      tempos: { ...tempos, [simulation]: tempo },
    }));
    stored.store({ ...stored.value(), [simulation()]: tempo });
  };

  return {
    /** The device shown: another one in each frame while a process runs */
    moment,
    /** The same about ten times a second, for what is read */
    numbers,
    /** Of this frame */
    particles,
    /**
     * The change whose current over time tells something, else `null`. Its curve is worth a computation
     * of the whole process: read it only where it is drawn.
     */
    current,
    /** The same for the last change, however long ago it was */
    told,
    /** What is shown, by its key in `EFFECTS`: "storage" in place of the case while stored charge flows off */
    effect,
    /** Seconds into the thought experiment, while it stands in place of the device */
    thought,
    think: () => move(() => ({ thought: thoughtNow("wished") })),
    clock: {
      isPaused,
      toggle: () => {
        // With less motion no frame would lead to the end.
        if (isPaused() && lessMotion())
          move(({ run, simulation, tempos }) => ({
            run: after(run, 0, tempos[simulation]),
          }));
        else if (!isPaused()) move(({ run }) => ({ run: withTexts(run) }));
        setPaused((isPaused) => !isPaused);
      },
      step: (direction: 1 | -1) => {
        setPaused(true);
        move(({ run, simulation, tempos, thought }) => ({
          run: stepped(run, direction, tempos[simulation]),
          thought: thoughtAfter(thought, direction * tempos[simulation].step),
        }));
      },
      /** A process is under way, in the pause, too. */
      isRunning: isUnderWay,
      /** Real time since the last change in s, in each frame */
      t: () => run().t,
      /** Time of the particles in s, in each frame; a step back leads back. */
      particles: () => run().particles,
      /** The same about ten times a second */
      read: t,
    },
    tempo: {
      now: tempo,
      /** The slow motion of this moment: while stored charge flows off, it is slower than set. */
      slow,
      set: chooseTempo,
      setAuto: (auto: boolean) => {
        const { slow: usual } = TEMPO[simulation()];
        chooseTempo(
          auto
            ? automatic(tempo(), pace(run().change), usual)
            : // By hand it goes on as it is.
              { ...tempo(), slow: slow(), auto },
        );
      },
      reset: () => chooseTempo(TEMPO[simulation()]),
    },
  };
}
