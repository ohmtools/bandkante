import { excessAlong, exponentAt, type MaterialAt } from "~/lib/physics";
import type { ChargeBlock, Profile, Region } from "~/lib/profile";

import { excessByLight, shareLight } from "./light";
import type { Doped, Junction, Neutral, Point } from "./model";

/** ln of the density of the minorities in the neutral regions, by the distance from the zone in cm */
export interface Minorities {
  p(delta: number): number;
  n(delta: number): number;
}

/** Edges of the zone, cm from the left contact */
export const edgesOf = ({ settings: { Wp } }: Junction, { zone }: Point) => ({
  from: Wp - zone.wa,
  to: Wp + zone.wb,
});

export function regionsOf(junction: Junction, point: Point): Region[] {
  const { p, settings } = junction;
  const { from, to } = edgesOf(junction, point);
  return [
    { kind: p ? "p" : "metal", from: 0, to: from },
    { kind: "depletion", from, to },
    { kind: "n", from: to, to: settings.Wp + settings.Wn },
  ];
}

export function blocksOf(junction: Junction, point: Point): ChargeBlock[] {
  const { p, n, material, settings } = junction;
  const { from, to } = edgesOf(junction, point);
  const { Emax, Ea, Eb } = point.zone;
  const ofDonors: ChargeBlock = {
    from: settings.Wp,
    to,
    rho: material.q * n.N,
    fieldFrom: -Emax,
    fieldTo: 0 - Eb,
  };
  if (!p) return [ofDonors];
  return [
    {
      from,
      to: settings.Wp,
      rho: -material.q * p.N,
      fieldFrom: 0 - Ea,
      fieldTo: -Emax,
    },
    ofDonors,
  ];
}

/** ln of the density of the minorities at the edge of the zone, where n·p = n_i²·e^(U_j/U_T) */
export const lnAtZone = (
  { majority, lnMinority }: Doped,
  { excess }: Neutral,
  material: MaterialAt,
  Uj: number,
) =>
  lnMinority +
  exponentAt(material, Uj) +
  Math.log(majority / (majority + excess));

/** In the steady state: what diffuses from the zone to the contact, and what the light creates on the way */
export function steadyMinorities(junction: Junction, point: Point): Minorities {
  const { lit, settings, material } = junction;
  const { from, to } = edgesOf(junction, point);
  const stretches =
    lit?.isStrongEnough && shareLight(lit, from, to, settings.Wp + settings.Wn);

  const along = (region: Doped, part: Neutral, side: "p" | "n") => {
    const { L, tau, lnMinority } = region;
    const { width } = part;
    // Over m₀ and as logarithms nothing is lost, however deep in reverse.
    const lnRise = lnAtZone(region, part, material, point.Uj) - lnMinority;
    return (from: number) => {
      // A rounding behind the contact there would be less than none.
      const delta = Math.min(from, width);
      const share = excessAlong(delta, 1, 0, width, L);
      const lnTimes =
        lnRise > 700
          ? Math.log(share) + lnRise
          : Math.log(1 - share + share * Math.exp(lnRise));
      const dark = lnMinority + Math.max(Math.min(0, lnRise), lnTimes);
      const byLight = stretches
        ? lit.g * excessByLight(stretches[side], delta, width, L, tau)
        : 0;
      return byLight > 0 ? Math.log(Math.exp(dark) + byLight) : dark;
    };
  };
  return {
    p:
      junction.p && point.p ? along(junction.p, point.p, "p") : () => -Infinity,
    n: along(junction.n, point.n, "n"),
  };
}

const PARTS = ["n", "p", "WL", "WV", "WFn", "WFp", "E", "phi"] as const;

export function profileOf(
  junction: Junction,
  point: Point,
  minorities: Minorities,
) {
  const { material, p, n, settings } = junction;
  const { UT, Wg, NLT, NVT } = material;
  const { Uj, barrier, zone } = point;
  const { from, to } = edgesOf(junction, point);
  const [lnNL, lnNV] = [Math.log(NLT), Math.log(NVT)];
  /** As neutral as before: as many majorities more as minorities */
  const lnMajorities = ({ majority, minority }: Doped, lnMinorities: number) =>
    Math.log(majority + Math.exp(lnMinorities) - minority);

  // ln n and ln p at the edges of the zone
  const right = { p: minorities.n(0), n: 0 };
  right.n = lnMajorities(n, right.p);
  const left = p
    ? { n: minorities.p(0), p: 0 }
    : { n: right.n - barrier / UT, p: right.p + barrier / UT };
  if (p) left.p = lnMajorities(p, left.n);

  const WLAtLeft = p ? Wg - UT * (lnNV - Math.log(p.majority)) : Wg;
  const WFOfElectrons = (WL: number, lnN: number) => WL - UT * (lnNL - lnN);
  const WFOfMetal = WFOfElectrons(WLAtLeft - barrier, right.n) - Uj;

  const inZone = (x: number) => {
    const { Emax, Ea, Eb, wa, wb } = zone;
    const isLeft = x < settings.Wp;
    const inside = isLeft ? x - from : to - x;
    const [atEdge, width] = isLeft ? [Ea, wa] : [Eb, wb];
    const rise = ((Emax - atEdge) * inside) / width;
    const across = (atEdge + rise / 2) * inside;
    return {
      E: -(atEdge + rise),
      phi: isLeft ? across : barrier - across,
    };
  };

  return (x: ArrayLike<number>): Profile => {
    const profile = Object.fromEntries(
      PARTS.map((part) => [part, new Float64Array(x.length)]),
    ) as unknown as Profile;
    for (let i = 0; i < x.length; i++) {
      if (!p && x[i] < settings.Wp) {
        profile.WL[i] = profile.WV[i] = NaN;
        profile.WFn[i] = profile.WFp[i] = WFOfMetal;
        continue;
      }
      let E = 0;
      let phi = 0;
      let lnN: number;
      let lnP: number;
      if (p && x[i] <= from) {
        lnN = minorities.p(from - x[i]);
        lnP = lnMajorities(p, lnN);
      } else if (x[i] >= to) {
        phi = barrier;
        lnP = minorities.n(x[i] - to);
        lnN = lnMajorities(n, lnP);
      } else {
        ({ E, phi } = inZone(x[i]));
        const share = phi / barrier;
        lnN = left.n + (right.n - left.n) * share;
        lnP = left.p + (right.p - left.p) * share;
      }
      const WL = WLAtLeft - phi;
      profile.n[i] = Math.exp(lnN);
      profile.p[i] = Math.exp(lnP);
      profile.WL[i] = WL;
      profile.WV[i] = WL - Wg;
      profile.WFn[i] = WFOfElectrons(WL, lnN);
      profile.WFp[i] = WL - Wg + UT * (lnNV - lnP);
      profile.E[i] = E;
      profile.phi[i] = phi;
    }
    return profile;
  };
}
