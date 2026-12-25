import type { Glide, Process } from "~/lib/device";
import {
  diffuse,
  growingPlaces,
  marching,
  sharesWithin,
  stepAfter,
} from "~/lib/diffusion";
import { effectiveLength, root } from "~/lib/physics";
import type { SettingsOf } from "~/lib/settings";
import { LASTS } from "~/lib/time/glide";

import { describe } from "./describe";
import { shareLight, type Stretch } from "./light";
import {
  type Doped,
  type Junction,
  junctionAt,
  type Neutral,
  type Point,
  pointAt,
} from "./model";
import {
  edgesOf,
  lnAtZone,
  type Minorities,
  steadyMinorities,
} from "./profile";
import type { JunctionState } from "./state";
import {
  bulkResistance,
  conductance,
  type Operation,
  operateAt,
  rootFrom,
  withBreakdown,
} from "./steady";

/** In each region: with 60 the front of the charge that flows off gets blurred. */
const PLACES = 100;
const FIRST_STEP = 1 / 200;

/** From this share of the time on the solution fades into the steady state, whatever little is still on its way. */
const FADE = 0.85;

/** Below it a number loses its digits. */
const LEAST_DENSITY = 1e-290;

const NOTHING = new Float64Array(PLACES);

type Side = "p" | "n";

/** The minorities of each region at its places, all of them, cm⁻³ */
type Stored = Record<Side, Float64Array>;

interface Moment {
  t: number;
  /** With the currents that flow then */
  point: Point;
  stored: Stored;
  /** When the stored charge was used up, once it is */
  storage?: number;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;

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

/** One step in a region. It is linear in the density at the edge of the zone, so two solutions tell it for any. */
function stepIn(
  region: Doped,
  { width, LEff }: Neutral,
  places: Float64Array,
  before: Float64Array,
  dt: number,
  { g, from, to }: Stretch & { g: number },
) {
  const { D, tau, L, minority } = region;
  const x = places.map((share) => share * width);
  const thermal = minority / tau;
  const pairs =
    g > 0
      ? sharesWithin(x, from, to).map((share) => share * g + thermal)
      : new Float64Array(PLACES).fill(thermal);
  const rest = diffuse(
    x,
    { D, tau, g: pairs, left: { value: 0 }, right: { value: minority } },
    before,
    dt,
  );
  const byEdge = diffuse(
    x,
    { D, tau, left: { value: 1 }, right: { value: 0 } },
    NOTHING,
    dt,
  );
  // Where the zone nearly fills the region the steady state counts more than is left of it.
  const times = effectiveLength(width, L) / LEff;
  return {
    /** Into the region, 1/(cm²·s) */
    flux: (edge: number) => times * (rest.fluxLeft + edge * byEdge.fluxLeft),
    after: (edge: number) => rest.c.map((c, i) => c + edge * byEdge.c[i]),
  };
}

/** What flows into a region at the zone. As much of it counts for the light as in the steady state, at most. */
function withFlow(part: Neutral, flow: number): Neutral {
  const jph = Math.max(part.jph, Math.min(0, flow - part.j));
  return { ...part, j: flow - jph, jph };
}

/** The junction `dt` after `last` with the voltage U across it and the resistance R, Ω·cm² */
function advance(
  last: Moment,
  dt: number,
  junction: Junction,
  { U, R }: { U: number; R: number },
  places: Stored,
): Moment {
  const { p, n, lit, material, settings } = junction;
  const { Wp, Wn } = settings;
  // The regions are as wide as after the last step.
  const before = pointAt(junction, last.point.Uj);
  const { from, to } = edgesOf(junction, before);
  const g = lit?.g ?? 0;
  const lights = lit
    ? shareLight(lit, from, to, Wp + Wn)
    : { p: { from: 0, to: 0 }, n: { from: 0, to: 0 } };
  const inP = stepIn(p!, before.p!, places.p, last.stored.p, dt, {
    g,
    ...lights.p,
  });
  const inN = stepIn(n, before.n, places.n, last.stored.n, dt, {
    g,
    ...lights.n,
  });

  const flowing = (Uj: number) => {
    const point = pointAt(junction, Uj);
    const edgeOfP = Math.exp(lnAtZone(p!, point.p!, material, Uj));
    const edgeOfN = Math.exp(lnAtZone(n, point.n, material, Uj));
    const jn = material.q * inP.flux(edgeOfP);
    const jp = material.q * inN.flux(edgeOfN);
    const j = jn + jp + point.jRLZ + point.jT + point.jBR + point.jphZone;
    return { point, edgeOfP, edgeOfN, jn, jp, j };
  };
  const left = (Uj: number) => Uj - U + R * flowing(Uj).j;
  const guess = last.point.Uj;
  const Uj = rootFrom(left, guess, Math.min(Math.abs(left(guess)), 1));
  const { point, edgeOfP, edgeOfN, jn, jp, j } = flowing(Uj);
  const parts = { p: withFlow(point.p!, jn), n: withFlow(point.n, jp) };
  const jph = point.jphZone + parts.p.jph + parts.n.jph;
  return {
    t: last.t + dt,
    point: withBreakdown({ ...point, ...parts, jph, j }, U, R),
    stored: { p: inP.after(edgeOfP), n: inN.after(edgeOfN) },
    storage: last.storage,
  };
}

/** What is shown when the change begins, as the first of all moments */
function firstOf(
  { values, jn, regions, profile }: JunctionState,
  junction: Junction,
  places: Stored,
): Moment {
  const [ofP, , ofN] = regions;
  // Places ascend, and those of the p region count from the zone.
  const inP = places.p.map((share) => mix(ofP.to, ofP.from, share)).reverse();
  const inN = places.n.map((share) => mix(ofN.from, ofN.to, share));
  const point = pointAt(junction, values.Uj!);
  return {
    t: 0,
    point: {
      ...point,
      p: { ...point.p!, j: jn },
      n: { ...point.n, j: values.jpS! },
      jRLZ: values.jRLZ!,
      jT: values.jT!,
      jph: values.jph!,
      jBR: values.jBR!,
      j: values.j!,
    },
    stored: { p: profile(inP).n.reverse(), n: profile(inN).p },
  };
}

/** Close at the zone, as shares of the regions */
function placesFor(junctions: readonly Junction[]): Stored {
  const of = (side: Side) => {
    const shares = junctions.map((one) => one[side]!.L / one[side]!.width);
    return growingPlaces(1, Math.min(1, ...shares) * FIRST_STEP, PLACES);
  };
  return { p: of("p"), n: of("n") };
}

/** ln of the minorities between two steps, k of the way from `from` to `to`, at the voltage of `point` */
function between(
  junction: Junction,
  point: Point,
  places: Stored,
  [from, to]: readonly [Stored, Stored],
  k: number,
): Minorities {
  const steady = steadyMinorities(junction, point);
  const of = (side: Side) => {
    const edge = Math.exp(steady[side](0));
    const shares = places[side];
    const at = (i: number) =>
      i === 0 ? edge : mix(from[side][i], to[side][i], k);
    return (delta: number) => {
      const share = delta / point[side]!.width;
      let [i, end] = [0, PLACES - 1];
      while (end - i > 1) {
        const middle = (i + end) >> 1;
        if (shares[middle] <= share) i = middle;
        else end = middle;
      }
      const inside = (share - shares[i]) / (shares[end] - shares[i]);
      const m = mix(at(i), at(end), Math.min(1, inside));
      return m > LEAST_DENSITY ? Math.log(m) : steady[side](delta);
    };
  };
  return { p: of("p"), n: of("n") };
}

/** Charge is stored that has to flow off first. */
export const isSwitchedIntoReverse = (
  { values, settings, isStoring }: JunctionState,
  { U, metal }: SettingsOf["junction"],
) => !metal && U < 0 && values.Uj! > 0 && (isStoring || settings.U >= 0);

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

  const { Uj, Tj, j } = shown.values as Record<"Uj" | "Tj" | "j", number>;
  // The source switches at once, and the resistor of the circuit limits the current.
  const isReversing = isSwitchedIntoReverse(shown, to);
  // The bulk is that of the new steady state. One that heated itself up has to cool first: with the
  // resistance of the cold one its current would ask for a voltage that nobody applied.
  const isHot = Tj - shown.settings.T > 1;
  const resistanceOf = (junction: Junction) => {
    if (isReversing) return constants.RV;
    return isHot ? bulkResistance(junction, to.U) : steady.R;
  };
  const junctionOn = (t: number, U = to.U) => {
    const k = glide.share(t);
    return junctionAt(
      { ...glide.at(t), U },
      constants,
      1 / mix(1 / Tj, 1 / steady.junction.material.T, k),
    );
  };
  const across = isReversing ? to.U : Uj + resistanceOf(junctionOn(0)) * j;
  // While charge is stored the source has another voltage than the junction and its bulk.
  const U = isReversing || shown.isStoring ? across : shown.settings.U;

  const ends = [junctionOn(0), steady.junction];
  const shortest = Math.min(...ends.flatMap(({ p, n }) => [p!.tau, n.tau]));
  const places = placesFor(ends);
  const after = (last: Moment, dt: number) => {
    const t = last.t + dt;
    const junction = junctionOn(t);
    const circuit = {
      U: mix(across, to.U, glide.share(t)),
      R: resistanceOf(junction),
    };
    return advance(last, dt, junction, circuit, places);
  };
  const march = marching<Moment>(firstOf(shown, ends[0], places), (last) => {
    const dt = stepAfter(last.t - (last.storage ?? 0), shortest, tau);
    const next = after(last, dt);
    if (!isReversing || last.storage !== undefined || next.point.Uj > 0)
      return next;
    const until = root(
      (dt) => -after(last, dt).point.Uj,
      1e-6 * dt,
      dt,
      1e-3 * dt,
    );
    return { ...after(last, until), storage: last.t + until };
  });

  /** As soon as U_j passes 0; light may keep it above. */
  const storage = () => {
    for (let k = 1; isReversing && k <= 10 * LASTS; k++) {
      const { storage } = march.around((k / 10) * tau).to;
      if (storage !== undefined) return storage;
    }
    return undefined;
  };
  const duration = () => (storage() ?? 0) + LASTS * tau;
  const fadeAt = (t: number) =>
    t <= FADE * LASTS * tau
      ? 0
      : Math.max(0, (t / duration() - FADE) / (1 - FADE));

  const operationAt = (junction: Junction, point: Point): Operation => {
    const { U } = junction.settings;
    const R = bulkResistance(junction, U);
    const gd = conductance(junction, point, U, R);
    return { junction, point, R, gd, isRunaway: false };
  };
  return {
    get duration() {
      return duration();
    },
    get storage() {
      return storage();
    },
    at(t) {
      if (t <= 0) return shown;
      const fade = fadeAt(t);
      if (fade >= 1) return end;
      const junction = junctionOn(t, mix(U, glide.to.U, glide.share(t)));
      const { from, to, share } = march.around(t);
      const solved = withCurrents(
        pointAt(junction, mix(from.point.Uj, to.point.Uj, share)),
        from.point,
        to.point,
        share,
      );
      const stored = [from.stored, to.stored] as const;
      const minorities = between(junction, solved, places, stored, share);
      if (fade === 0)
        return describe(operationAt(junction, solved), minorities, isReversing);

      const point = withCurrents(
        pointAt(junction, mix(solved.Uj, steady.point.Uj, fade)),
        solved,
        steady.point,
        fade,
      );
      const last = steadyMinorities(steady.junction, steady.point);
      const faded = (side: Side) => (delta: number) => {
        const share = delta / point[side]!.width;
        const of = (one: Minorities, { [side]: part }: Point) =>
          one[side](share * part!.width);
        return mix(of(minorities, solved), of(last, steady.point), fade);
      };
      return describe(
        operationAt(junction, point),
        { p: faded("p"), n: faded("n") },
        isReversing,
      );
    },
    get current() {
      const last = { t: duration(), point: steady.point };
      const moments = [...march.until(last.t), last];
      return {
        x: moments.map(({ t }) => t),
        y: moments.map(({ t, point }) => mix(point.j, last.point.j, fadeAt(t))),
      };
    },
  };
}
