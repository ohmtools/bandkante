import type { Glide, Process } from "~/lib/device";
import {
  type Diffusion,
  diffusionAt,
  evenPlaces,
  growingPlaces,
  marching,
  stepAfter,
} from "~/lib/diffusion";
import { mix } from "~/lib/mix";
import { effectiveLength, placeIn, root } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";
import { begunWith } from "~/lib/stored";
import { fadeAt, LASTS } from "~/lib/time/glide";

import { describe } from "./describe";
import { shareLight } from "./light";
import {
  type Junction,
  junctionAt,
  type Neutral,
  type Point,
  pointAt,
} from "./model";
import { edgesOf, lnAtZone, steadyMinorities } from "./profile";
import type { JunctionState } from "./state";
import {
  bulkResistance,
  conductance,
  operate,
  type Operation,
  operateAt,
  rootFrom,
  withBreakdown,
} from "./steady";

/** In each region */
const PLACES = 60;
/** From the zone, as a share of the diffusion length */
const FIRST_STEP = 1 / 200;

/** V, for the voltage of the junction */
const TOLERANCE = 1e-7;

/** Below it a number loses its digits. */
const LEAST_DENSITY = 1e-290;

type Side = "p" | "n";

/** The minorities of each region at its places, all of them, cm⁻³ */
type Stored = Record<Side, Float64Array>;

/** Places as shares of a region from the zone to the contact; from there the next step, and the steady state */
interface Grid {
  places: Float64Array;
  step: ReturnType<typeof diffusionAt>;
  settle: ReturnType<typeof diffusionAt>;
}
type Grids = Record<Side, Grid>;

interface Moment {
  t: number;
  /** With the currents that flow then */
  point: Point;
  stored: Stored;
  /** So many there are in equilibrium. */
  least: Record<Side, number>;
  /** When the stored charge was used up, once it is */
  storage?: number;
}

const leastIn = ({ p, n }: Junction) => ({ p: p!.minority, n: n.minority });

/** `point` with currents between those of `a` and `b` */
function withCurrents(point: Point, a: Point, b: Point, k: number): Point {
  const of = (name: "jRLZ" | "jT" | "jph" | "jBR" | "j") =>
    mix(a[name], b[name], k);
  return {
    ...point,
    p: { ...point.p!, j: mix(a.p!.j, b.p!.j, k) },
    n: { ...point.n, j: mix(a.n.j, b.n.j, k) },
    jRLZ: of("jRLZ"),
    jT: of("jT"),
    jph: of("jph"),
    jBR: of("jBR"),
    j: of("j"),
  };
}

/** The minorities of a region with the zone and the light that `point` leaves it, for any density at the zone */
function minoritiesIn(
  junction: Junction,
  point: Point,
  side: Side,
  { places, step, settle }: Grid,
) {
  const { lit, settings } = junction;
  const { D, L, minority } = junction[side]!;
  const tau = junction.settings.tau0;
  const { width, LEff } = point[side]!;
  const { from, to } = edgesOf(junction, point);
  const equation: Diffusion = {
    width,
    D,
    tau,
    g: minority / tau,
    lit: lit && {
      g: lit.g,
      ...shareLight(lit, from, to, settings.Wp + settings.Wn)[side],
    },
    right: { value: minority },
  };
  // Where the zone nearly fills the region the steady state counts more than is left of it.
  const times = effectiveLength(width, L) / LEff;
  const steady = settle(equation, places, Infinity);
  return {
    steady: steady.after,
    after(before: Float64Array, dt: number) {
      const next = step(equation, before, dt);
      return {
        /** Into the region, 1/(cm²·s), beyond that of the steady state */
        flux: (edge: number) => times * (next.flux(edge) - steady.flux(edge)),
        stored: next.after,
      };
    },
  };
}

/** What flows into a region at the zone. As much of it counts for the light as in the steady state, at most. */
function withFlow(part: Neutral, flow: number): Neutral {
  const jph = Math.max(part.jph, Math.min(0, flow - part.j));
  return { ...part, j: flow - jph, jph };
}

/** How many times as many; as one where both are next to none */
const ratio = (density: number, other: number) =>
  Math.max(density, LEAST_DENSITY) / Math.max(other, LEAST_DENSITY);

/** The steady minorities at the places of a grid, and how many times as many they are as those that the steps lead to */
function exactly(
  junction: Junction,
  point: Point,
  side: Side,
  grid: Grid,
): { steady: Float64Array; times: Float64Array } {
  const { width } = point[side]!;
  const lnSteady = steadyMinorities(junction, point)[side];
  const steady = grid.places.map((share) => Math.exp(lnSteady(share * width)));
  const least = minoritiesIn(junction, point, side, grid).steady(steady[0]);
  const last = steady.length - 1;
  // At the contact nothing but rounding tells them apart.
  steady[last] = least[last];
  return { steady, times: steady.map((m, i) => ratio(m, least[i])) };
}

/** What tells the current: U = U_j + R·j */
interface Circuit {
  U: number;
  R: number;
}

/** The junction `dt` after `last` */
function advance(
  last: Moment,
  dt: number,
  junction: Junction,
  { U, R }: Circuit,
  grids: Grids,
): Moment {
  const { p, n, material } = junction;
  // The regions are as wide as after the last step.
  const before = pointAt(junction, last.point.Uj);
  const [inP, inN] = (["p", "n"] as const).map((side) => {
    // The change of T only takes the time of the eye: pairs without voltage and light keep up with it.
    const [was, now] = [last.least[side], junction[side]!.minority];
    const stored = last.stored[side].map((m) =>
      m < was ? (m / was) * now : m - was + now,
    );
    return minoritiesIn(junction, before, side, grids[side]).after(stored, dt);
  });

  const flowing = (Uj: number) => {
    const point = pointAt(junction, Uj);
    const edgeOfP = Math.exp(lnAtZone(p!, material, Uj));
    const edgeOfN = Math.exp(lnAtZone(n, material, Uj));
    const jn = material.q * inP.flux(edgeOfP) + point.p!.j + point.p!.jph;
    const jp = material.q * inN.flux(edgeOfN) + point.n.j + point.n.jph;
    const j = jn + jp + point.jRLZ + point.jT + point.jBR + point.jphZone;
    return { point, edgeOfP, edgeOfN, jn, jp, j };
  };
  const left = (Uj: number) => Uj - U + R * flowing(Uj).j;
  const guess = last.point.Uj;
  const first = Math.min(Math.abs(left(guess)), 1);
  const Uj = rootFrom(left, guess, first, TOLERANCE);
  const { point, edgeOfP, edgeOfN, jn, jp, j } = flowing(Uj);
  const parts = { p: withFlow(point.p!, jn), n: withFlow(point.n, jp) };
  const jph = point.jphZone + parts.p.jph + parts.n.jph;
  return {
    t: last.t + dt,
    point: withBreakdown({ ...point, ...parts, jph, j }, U, R),
    stored: { p: inP.stored(edgeOfP), n: inN.stored(edgeOfN) },
    least: leastIn(junction),
    storage: last.storage,
  };
}

/** What is shown when the change begins, as the first of all moments */
function firstOf(
  { values, jn, regions, profile }: JunctionState,
  junction: Junction,
  grids: Grids,
): Moment {
  const point = pointAt(junction, values.Uj);
  const [ofP, , ofN] = regions;
  // Places ascend, and those of the p region count from the zone.
  const inP = grids.p.places.map((share) => mix(ofP.to, ofP.from, share));
  const inN = grids.n.places.map((share) => mix(ofN.from, ofN.to, share));
  const all = {
    p: profile(inP.reverse()).n.reverse(),
    n: profile(inN).p,
  };
  const storedIn = (side: Side) =>
    exactly(junction, point, side, grids[side]).times.map(
      (times, i) => all[side][i] / times,
    );
  return {
    t: 0,
    point: {
      ...point,
      p: { ...point.p!, j: jn },
      n: { ...point.n, j: values.jpS },
      jRLZ: values.jRLZ,
      jT: values.jT,
      jph: values.jph,
      jBR: values.jBR,
      j: values.j,
    },
    stored: { p: storedIn("p"), n: storedIn("n") },
    least: leastIn(junction),
  };
}

/** Close at the zone, as shares of the regions */
function gridsFor(junctions: readonly Junction[]): Grids {
  const of = (side: Side): Grid => {
    const shares = junctions.map((one) => one[side]!.L / one[side]!.width);
    const first = Math.min(1, ...shares) * FIRST_STEP;
    const places = growingPlaces(1, first, PLACES);
    return {
      places,
      step: diffusionAt(places),
      settle: diffusionAt(places),
    };
  };
  return { p: of("p"), n: of("n") };
}

/** ln of how many times as many minorities as in the steady state there are, by the share of the region */
function timesAlong(
  places: Float64Array,
  stored: Float64Array,
  steady: Float64Array,
) {
  const times = steady.map((m, i) => Math.log(ratio(stored[i], m)));
  return (share: number) => {
    let [i, end] = [0, places.length - 1];
    while (end - i > 1) {
      const middle = (i + end) >> 1;
      if (places[middle] <= share) i = middle;
      else end = middle;
    }
    const inside = Math.min(1, (share - places[i]) / (places[end] - places[i]));
    // Exact at both ends: at the contact there are 10^20 times fewer than at the place before.
    const between = (values: Float64Array) =>
      values[i] * (1 - inside) + values[end] * inside;
    // Next to the zone and to the contact, where both are the same, they rise or fall in straight lines.
    return i === 0 || end === places.length - 1
      ? Math.log(ratio(between(stored), between(steady)))
      : between(times);
  };
}

/** The minorities along a region, by how many times as many as at rest are stored. Made here, they hold no state that was shown before. */
function onTheWay(
  atRest: (delta: number) => number,
  more: (share: number) => number,
  width: number,
  weight: number,
) {
  return (delta: number) =>
    atRest(delta) + weight * more(placeIn(delta, width) / width);
}

/** Of U_T: at so low a voltage of the junction there are hardly more minorities than without one. */
const USED_UP = 0.01;

/** Of U_T in a tenth of the lifetime */
const STANDS_STILL = 0.001;

/** Shares of the lifetime: nobody sees charge that flows off faster. */
const LEAST_STORAGE = 0.01;

/**
 * Charge is stored that has to flow off first: enough to keep up the current of the switch for a while.
 * What the light alone lifts U_j to stores none that would flow off.
 */
function isSwitchedIntoReverse(
  { values, settings, constants, tau, isStoring }: JunctionState,
  { U, metal }: SettingsOf["junction"],
) {
  const { Uj, UT, CD } = values;
  if (metal || U >= 0 || Uj <= 0) return false;
  const byLight = Math.max(0, Uj - settings.U);
  const charge = CD * UT * Math.exp(-byLight / UT);
  return isStoring || charge > LEAST_STORAGE * tau * (-U / constants.RV);
}

/** The junction at the moment t of a change, by itself with the voltage that it ends at */
type JunctionOn = (t: number, U?: number) => Junction;

/** One steady state after the other */
function gliding(
  glide: Glide<"junction">,
  end: JunctionState,
  junctionOn: JunctionOn,
): Process<"junction"> {
  const duration = LASTS * glide.tau;
  const operationAt = (t: number): Operation => {
    const { U } = glide.at(t);
    const junction = junctionOn(t, U);
    const { point, R } = operate(junction, U);
    const gd = conductance(junction, point, U, R);
    return { junction, point, R, gd, isRunaway: false };
  };
  return {
    duration,
    at: (t) => (t >= duration ? end : describe(operationAt(t))),
    get current() {
      const x = evenPlaces(duration, LASTS * 10 + 1);
      return { x, y: x.map((t) => operationAt(t).point.j) };
    },
  };
}

/** What stands around the junction during a change: the source, and what is in the way of the current */
function sourceOf(
  shown: JunctionState,
  { to, share }: Glide<"junction">,
  steady: Operation,
  junctionOn: JunctionOn,
) {
  const { Uj, Tj, j } = shown.values;
  const { RV } = shown.constants;
  // The source switches at once, and the resistor of the circuit limits the current.
  const isReversing = isSwitchedIntoReverse(shown, to);
  /** The resistor holds back all but the photocurrent. Once the charge is used up, it gives way to the bulk, softly at first. */
  const reversing = (t: number, storage = t): Circuit => {
    const R = RV * (steady.R / RV) ** (share(t - storage) ** 3);
    return { U: to.U + (R - steady.R) * steady.point.jph, R };
  };
  // The bulk is that of the new steady state. One that heated itself up has to cool first: with the
  // resistance of the cold one its current would ask for a voltage that nobody applied.
  const isHot = Tj - shown.settings.T > 1;
  const bulkOf = (junction: Junction) =>
    isHot ? bulkResistance(junction, to.U) : steady.R;
  const across = Uj + bulkOf(junctionOn(0)) * j;
  // While charge is stored the source has another voltage than the junction and its bulk.
  const isHeldUp = shown.isStoring && Uj > 0;
  const before = isReversing ? to.U : isHeldUp ? across : shown.settings.U;
  return {
    isReversing,
    /** The voltage that is shown for the source */
    voltageAt: (t: number) => mix(before, to.U, share(t)),
    /** What the current goes by; `storage`: when the stored charge was used up */
    circuitAt: (t: number, junction: Junction, storage?: number): Circuit =>
      isReversing
        ? reversing(t, storage)
        : { U: mix(across, to.U, share(t)), R: bulkOf(junction) },
  };
}

/** A change of a pn junction: the minorities follow the diffusion equation, and the circuit tells the voltage. */
export function begin(
  shown: JunctionState,
  glide: Glide<"junction">,
): Process<"junction"> {
  const { constants } = shown;
  const { tau, to } = glide;
  const steady = operateAt(to, constants);
  const end = describe(steady);
  // Only majorities carry the current to a metal: nothing is stored.
  if (to.metal) return { duration: 0, at: () => end };

  const { Uj, Tj, UT } = shown.values;
  const junctionOn: JunctionOn = (t, U = to.U) => {
    const k = glide.share(t);
    return junctionAt(
      { ...glide.at(t), U },
      constants,
      1 / mix(1 / Tj, 1 / steady.junction.material.T, k),
    );
  };
  if (glide.isSteady) return gliding(glide, end, junctionOn);

  const began = begunWith(shown, end);
  const source = sourceOf(shown, glide, steady, junctionOn);
  const { isReversing } = source;
  const ends = [junctionOn(0), steady.junction];
  const grids = gridsFor(ends);
  const pointBefore = pointAt(ends[0], Uj);
  const offBefore = {
    p: exactly(ends[0], pointBefore, "p", grids.p).times,
    n: exactly(ends[0], pointBefore, "n", grids.n).times,
  };
  const after = (last: Moment, dt: number) => {
    const t = last.t + dt;
    const junction = junctionOn(t);
    const circuit = source.circuitAt(t, junction, last.storage);
    return advance(last, dt, junction, circuit, grids);
  };
  const holdsCharge = ({ point }: Moment) => point.Uj > USED_UP * UT;
  const march = marching<Moment>(firstOf(shown, ends[0], grids), (last) => {
    const dt = stepAfter(last.t - (last.storage ?? 0), tau);
    const next = after(last, dt);
    if (!isReversing || last.storage !== undefined || holdsCharge(next))
      return next;
    const until = root(
      (dt) => USED_UP * UT - after(last, dt).point.Uj,
      1e-6 * dt,
      dt,
      1e-3 * dt,
    );
    return { ...after(last, until), storage: last.t + until };
  });

  /** Without light U_j falls by about U_T in each τ at least. Light may keep the charge there. */
  const findStorage = () => {
    for (let k = 1, before = Uj; isReversing; k++) {
      const { storage, point } = march.around((k / 10) * tau).to;
      if (storage !== undefined) return storage;
      const isFalling = before - point.Uj > STANDS_STILL * UT;
      if (k >= 10 * LASTS && !isFalling) break;
      before = point.Uj;
    }
    return undefined;
  };
  let found: { storage: number | undefined } | undefined;
  const storage = () => (found ??= { storage: findStorage() }).storage;
  const duration = () => (storage() ?? 0) + LASTS * tau;
  const findRecovery = () => {
    const from = storage();
    if (from === undefined) return undefined;
    const beyond = (t: number) => {
      const { from, to, share } = march.around(t);
      return Math.abs(mix(from.point.j, to.point.j, share) - steady.point.j);
    };
    const left = beyond(from) / 10;
    const step = tau / 20;
    let t = from;
    while (beyond(t + step) > left) {
      t += step;
      if (t > duration()) return undefined;
    }
    return root((t) => left - beyond(t), t, t + step, 1e-3 * step);
  };
  let recovered: { recovery: number | undefined } | undefined;
  // The duration may cost the whole process: not before it counts.
  const fadeOf = (t: number) => fadeAt(t, LASTS * tau) && fadeAt(t, duration());

  return {
    get duration() {
      return duration();
    },
    get storage() {
      return storage();
    },
    get recovery() {
      return (recovered ??= { recovery: findRecovery() }).recovery;
    },
    at(t) {
      if (t <= 0) return shown;
      const fade = fadeOf(t);
      if (fade === 1) return end;
      const junction = junctionOn(t, source.voltageAt(t));
      const { from, to: next, share } = march.around(t);
      const UjOf = mix(from.point.Uj, next.point.Uj, share);
      const point = withCurrents(
        pointAt(junction, mix(UjOf, steady.point.Uj, fade)),
        withCurrents(from.point, from.point, next.point, share),
        steady.point,
        fade,
      );
      const atRest = steadyMinorities(junction, point);
      const of = (side: Side) => {
        const [before, after] = [from.stored[side], next.stored[side]];
        const { steady, times } = exactly(junction, point, side, grids[side]);
        // The few places are off, as before the change at first and as in the steady state later on.
        const stored = times.map(
          (now, i) =>
            mix(before[i], after[i], share) *
            offBefore[side][i] ** (1 - glide.share(t)) *
            now ** glide.share(t),
        );
        stored[0] = steady[0];
        const more = timesAlong(grids[side].places, stored, steady);
        return onTheWay(atRest[side], more, point[side]!.width, 1 - fade);
      };
      const R = bulkResistance(junction, junction.settings.U);
      const gd = conductance(junction, point, junction.settings.U, R);
      const state = describe(
        { junction, point, R, gd, isRunaway: false },
        { p: of("p"), n: of("n") },
        isReversing,
      );
      return { ...state, began };
    },
    get current() {
      const last = { t: duration(), point: steady.point };
      const moments = [...march.until(last.t), last];
      return {
        x: moments.map(({ t }) => t),
        y: moments.map(({ t, point }) => mix(point.j, last.point.j, fadeOf(t))),
      };
    },
  };
}
