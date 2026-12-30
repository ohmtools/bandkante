import { clamp } from "~/lib/clamp";
import type { Constants } from "~/lib/constants";
import type { State } from "~/lib/device";
import { solved } from "~/lib/devices";
import type { Settings } from "~/lib/parameters";
import {
  type Particles,
  particlesAt,
  type Swarm,
  swarmAfter,
  swarmFollowing,
  swarmOf,
  swarmUntil,
} from "~/lib/particles";
import type { SettingsOf, Simulation } from "~/lib/settings";

import { atRest, type Change, changeOf } from "./change";
import { slowUntil, type Tempo, timeAfter } from "./tempo";

/** One simulation in time: each change, frame and step gives another one, none is altered. */
export interface Run {
  change: Change;
  /** Real time since the change, s: negative before it, `Infinity` at its end wherever that is */
  t: number;
  /** Particle time, s */
  particles: number;
  swarm: Swarm;
  /** The steady state that numbers and flows of the carriers belong to: they follow with the texts. */
  followed: State;
  /** On the screen since another device came, s */
  shownFor: number;
  lessMotion: boolean;
  /** Numbers and texts follow: about ten times a second, at the beginning, the end, a pause and with each step */
  isForText: boolean;
  /** On the screen since they followed, s */
  textAge: number;
}

/** What new settings begin, at what is shown. Without a run before, or in another simulation, all is at rest. */
export function begun(
  before: Run | undefined,
  settings: Settings,
  constants: Constants,
  {
    simulation,
    lessMotion,
    tempo,
  }: { simulation: Simulation; lessMotion: boolean; tempo?: Tempo },
): Run {
  const isForText = { isForText: true, textAge: 0 };
  if (before?.change.end.simulation !== simulation) {
    const state: State = solved(
      simulation,
      settings as SettingsOf[Simulation],
      constants,
    );
    return {
      change: atRest(state),
      t: 0,
      particles: 0,
      swarm: swarmOf(state),
      followed: state,
      shownFor: Infinity,
      lessMotion,
      ...isForText,
    };
  }

  const run = withLessMotion(before, lessMotion);
  const { begins, change } = changeOf(
    run.change,
    run.t,
    settings,
    constants,
    tempo,
  );
  if (change === run.change) return run;
  if (begins === "nothing") {
    // The carriers show nothing of it, but they may still be behind a change before.
    const isBehind = run.followed !== run.change.end;
    const next = { ...run, change, ...isForText };
    return isBehind ? withTexts(next) : { ...next, followed: change.end };
  }
  const next = { ...run, change, t: lessMotion ? Infinity : 0 };
  if (begins === "fade" || lessMotion)
    return {
      ...next,
      swarm: swarmOf(change.end, run.particles),
      followed: change.end,
      shownFor: begins === "fade" ? 0 : run.shownFor,
      ...isForText,
    };
  // A dragged slider begins one process after the other: the texts keep their pace.
  return isRunning(run) ? { ...next, isForText: false } : withTexts(next);
}

/** Those who want less motion see the end of the process, and nothing on its way. */
export function withLessMotion(run: Run, lessMotion: boolean): Run {
  if (run.lessMotion === lessMotion) return run;
  if (!lessMotion) return { ...run, lessMotion };
  return withTexts({
    ...run,
    lessMotion,
    t: Infinity,
    swarm: swarmOf(run.change.end, run.particles),
    followed: run.change.end,
  });
}

/** Numbers, texts and carriers say what the picture shows, also between two of their turns. */
export function withTexts(run: Run): Run {
  const { swarm, followed, particles, change, lessMotion } = run;
  const { end } = change;
  const shown = momentOf(run);
  const now = () =>
    followed === end
      ? swarmFollowing(swarm, shown, particles)
      : swarmAfter(swarm, end, particles, shown);
  return {
    ...run,
    // With less motion the time of the particles stands still.
    swarm: lessMotion ? swarmOf(end, particles, shown) : now(),
    followed: end,
    isForText: true,
    textAge: 0,
  };
}

/** So that as many steps back lead to exactly the same picture */
const onGrid = (seconds: number) => Math.round(seconds * 1e9) / 1e9;

const TEXT_EVERY = 0.1;

/** One frame of `seconds` on the screen later */
export function after(run: Run, seconds: number, tempo: Tempo): Run {
  const { change, t, lessMotion } = run;
  if (lessMotion)
    return t === Infinity ? run : withTexts({ ...run, t: Infinity });
  const next = change.hasEnded(t)
    ? t + seconds / tempo.slow
    : timeAfter(t, seconds, tempo, change.recovery);
  const textAge = run.textAge + seconds;
  const particles = onGrid(run.particles + seconds * tempo.particles);
  const later = {
    ...run,
    t: next,
    particles,
    swarm: swarmUntil(run.swarm, change.at(next), particles),
    shownFor: run.shownFor + seconds,
    isForText: false,
    textAge,
  };
  const isForText =
    textAge >= TEXT_EVERY || change.hasEnded(next) !== change.hasEnded(t);
  return isForText ? withTexts(later) : later;
}

export function stepped(run: Run, direction: 1 | -1, tempo: Tempo): Run {
  const { change, lessMotion } = run;
  const step = direction * tempo.step;
  const t = run.t === Infinity ? change.duration : run.t;
  const next = timeAfter(t, step, tempo, change.recovery);
  const isBeginning = Math.abs(next) * tempo.slow < 1e-9;
  return withTexts({
    ...run,
    t: isBeginning ? 0 : next,
    particles: lessMotion
      ? run.particles
      : onGrid(run.particles + step * tempo.particles),
    shownFor: run.shownFor + step,
  });
}

/** The device shown: the same object as long as nothing changes */
export const momentOf = ({ change, t }: Run): State => change.at(t);

/** A process is under way, also while it waits in the pause. */
export const isRunning = ({ change, t }: Run) => !change.hasEnded(t);

/** The slow motion at this moment */
export const slowOf = ({ change, t }: Run, tempo: Tempo) =>
  change.hasEnded(t) || t > (change.recovery ?? 0)
    ? tempo.slow
    : slowUntil(tempo, change.recovery);

/** The change whose current over time is to be shown: half as long again as the process lasts */
export function currentShown({ change, t, lessMotion }: Run): Change | null {
  if (!change.tellsCurrent) return null;
  const until = lessMotion ? t : t / 1.5;
  return change.hasEnded(until) ? null : change;
}

/** Another device comes with faint carriers, s on the screen. */
const FADE = 0.5;
const FAINT = 0.25;

const opacityOf = ({ shownFor, lessMotion }: Run) =>
  lessMotion ? 1 : clamp(FAINT + ((1 - FAINT) * shownFor) / FADE, FAINT);

/** Everybody on the device at this moment */
export function particlesOf(run: Run): Particles {
  const { carriers, flashes } = particlesAt(
    run.swarm,
    run.particles,
    momentOf(run),
  );
  const fade = opacityOf(run);
  const faded = <T extends { opacity: number }>(dots: readonly T[]) =>
    fade === 1
      ? dots
      : dots.map((dot) => ({ ...dot, opacity: dot.opacity * fade }));
  return {
    carriers: faded(carriers),
    flashes: run.lessMotion ? [] : faded(flashes),
  };
}
