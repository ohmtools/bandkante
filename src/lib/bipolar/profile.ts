import { negated } from "~/lib/mirror";
import { mix } from "~/lib/mix";
import {
  atEdge,
  type Doped,
  excessAlong,
  placeIn,
  type Zone,
} from "~/lib/physics";
import {
  emptyProfile,
  type Layered,
  type Profile,
  type Region,
} from "~/lib/profile";

import type { OperatingPoint } from "./operate";
import type { Part, Transistor } from "./transistor";

/** The logarithm of a density that may be too small for a number */
const ln = (density: number) => Math.log(Math.max(density, Number.MIN_VALUE));

/** Minorities at x between c1 at 0 and c2 at w: three parts that are never negative */
const minoritiesAlong = (
  x: number,
  c1: number,
  c2: number,
  w: number,
  { L, minority }: Doped,
) =>
  excessAlong(x, c1, c2, w, L) +
  (minority * (Math.expm1(-x / L) * Math.expm1((x - w) / L))) /
    (1 + Math.exp(-w / L));

/** −dc/dx of an excess that falls from `c1` at 0 to nothing at w */
const slopeAlong = (x: number, c1: number, w: number, L: number) =>
  (c1 * Math.exp(-x / L) * (1 + Math.exp((2 * (x - w)) / L))) /
  (-L * Math.expm1((-2 * w) / L));

/** What the voltage does over a stretch `d` in constant space charge, from where the field is `field` */
const parabola = (field: number, perCm: number, d: number) =>
  (field + (perCm * d) / 2) * d;

/** Of the npn; `asPnp` turns it. */
export function layersOf(
  transistor: Transistor,
  point: OperatingPoint,
): Layered {
  const { material, emitter, base, collector, UDBC, R } = transistor;
  const { q, eps, UT, Wg, NLT, NVT } = material;
  const { zoneBE, zoneBC, drop, wE, wB, wC, UjBE, UjBC } = point;

  const junctionBE = emitter.width;
  const end = emitter.width + base.width + collector.width;
  // Edges of the zones; punched through, the first one may be wider than the base.
  const x1 = wE;
  const x4 = end - wC;
  const x2 = Math.min(junctionBE + zoneBE.wb, x4);
  const x3 = Math.max(x2, emitter.width + base.width - zoneBC.wa);
  const junctionBC = Math.max(x3, emitter.width + base.width);

  const steepnessE = (q * emitter.N) / eps;
  const steepnessB = (q * base.N) / eps;
  const steepnessC = (q * collector.N) / eps;
  /** Each region takes its share of what drops across the bulk, evenly over its width. */
  const ohmic = (part: Part) => (drop * part.R) / R / part.width;
  const [ohmicE, ohmicB, ohmicC] = [emitter, base, collector].map(ohmic);

  const blocks = [
    {
      from: x1,
      to: junctionBE,
      rho: q * emitter.N,
      fieldFrom: ohmicE + zoneBE.Ea,
      fieldTo: ohmicE + zoneBE.Ea + steepnessE * (junctionBE - x1),
    },
    {
      from: junctionBE,
      to: x2,
      rho: -q * base.N,
      fieldFrom: ohmicB + steepnessB * (x2 - junctionBE),
      fieldTo: ohmicB,
    },
    {
      from: x3,
      to: junctionBC,
      rho: -q * base.N,
      fieldFrom: ohmicB,
      fieldTo: ohmicB - steepnessB * (junctionBC - x3),
    },
    {
      from: junctionBC,
      to: x4,
      rho: q * collector.N,
      fieldFrom: ohmicC - zoneBC.Eb - steepnessC * (x4 - junctionBC),
      fieldTo: ohmicC - zoneBC.Eb,
    },
  ];
  const regions: Region[] = [
    { kind: "n", from: 0, to: x1 },
    { kind: "depletion", from: x1, to: x2 },
    { kind: "p", from: x2, to: x3 },
    { kind: "depletion", from: x3, to: x4 },
    { kind: "n", from: x4, to: end },
  ];

  function profile(places: ArrayLike<number>): Profile {
    const [VBE, VBC] = [zoneBE.barrier, zoneBC.barrier];
    const [lnNLT, lnNVT] = [NLT, NVT].map(Math.log);
    const start = UT * (lnNLT - Math.log(emitter.majority));

    /** Majorities and minorities at the edge in the base and at the one outside */
    const edgesOf = ({ barrier }: Zone, Uj: number, outside: Doped) => {
      const [inBase, beside] = [base, outside].map(({ N, majority }) => {
        const { excess, lnDensity } = atEdge(material, N, Uj);
        return { majority: Math.log(majority + excess), minority: lnDensity };
      });
      return {
        barrier,
        inBase,
        beside,
        minorityInBase: Math.exp(inBase.minority),
        minorityOutside: Math.exp(beside.minority),
      };
    };
    const { excessInCollector } = point;
    const atBE = edgesOf(zoneBE, UjBE, emitter);
    const atBC = edgesOf(zoneBC, UjBC, collector);

    // What U_jBC has beyond U_D drops along ln n in the collector, so its Fermi level stays flat.
    const beyond = Math.max(0, UjBC - UDBC + VBC);
    const height = atBC.beside.majority - Math.log(collector.majority);
    const perLog = height > 0 ? beyond / height : 0;

    const inEmitter = (x: number) => {
      const { majority, minority } = emitter;
      const c = minoritiesAlong(x, minority, atBE.minorityOutside, wE, emitter);
      return {
        lnN: Math.log(majority + c - minority),
        lnP: ln(c),
        rise: 0,
        field: 0,
      };
    };
    const inBase = (x: number) => {
      const { majority, minority } = base;
      const [c1, c2] = [atBE.minorityInBase, atBC.minorityInBase];
      const c = minoritiesAlong(x - x2, c1, c2, wB, base);
      return {
        lnN: ln(c),
        lnP: Math.log(majority + c - minority),
        rise: VBE,
        field: 0,
      };
    };
    const inCollector = (x: number) => {
      const { majority, minority, L } = collector;
      const d = x - x4;
      const c1 = atBC.minorityOutside;
      const c = minoritiesAlong(placeIn(d, wC), c1, minority, wC, collector);
      const more = majority + c - minority;
      const lnN = Math.log(more);
      return {
        lnN,
        lnP: ln(c),
        rise: VBE - VBC + perLog * (atBC.beside.majority - lnN),
        field: (perLog * slopeAlong(d, excessInCollector, wC, L)) / more,
      };
    };
    /** `depth`: from the energy in the base down to that outside, 0 to the barrier; ln n and ln p go with it */
    const inZone = (
      { barrier, inBase, beside }: typeof atBE,
      depth: number,
      field: number,
    ) => ({
      lnN: mix(inBase.minority, beside.majority, depth / barrier),
      lnP: mix(inBase.majority, beside.minority, depth / barrier),
      rise: VBE - depth,
      field,
    });
    /** ln n, ln p, how far the bands rise from the emitter, V, and the field, without the drop across the bulk */
    const at = (x: number) => {
      if (x < x1) return inEmitter(x);
      if (x < junctionBE) {
        const depth = VBE - parabola(zoneBE.Ea, steepnessE, x - x1);
        return inZone(atBE, depth, zoneBE.Ea + steepnessE * (x - x1));
      }
      if (x < x2) {
        const depth = parabola(0, steepnessB, x2 - x);
        return inZone(atBE, depth, steepnessB * (x2 - x));
      }
      if (x < x3) return inBase(x);
      if (x < junctionBC) {
        const depth = parabola(0, steepnessB, x - x3);
        return inZone(atBC, depth, -steepnessB * (x - x3));
      }
      if (x < x4) {
        const depth = VBC - parabola(zoneBC.Eb, steepnessC, x4 - x);
        return inZone(atBC, depth, -zoneBC.Eb - steepnessC * (x4 - x));
      }
      return inCollector(x);
    };
    const bulkAt = (x: number) => {
      if (x < junctionBE) return { drops: ohmicE * x, field: ohmicE };
      if (x >= junctionBC)
        return { drops: drop - ohmicC * (end - x), field: ohmicC };
      const drops = ohmicE * emitter.width + ohmicB * (x - junctionBE);
      return { drops, field: ohmicB };
    };

    const profile = emptyProfile(places.length);
    for (let i = 0; i < places.length; i++) {
      const { lnN, lnP, rise, field } = at(places[i]);
      const bulk = bulkAt(places[i]);
      const b = rise + bulk.drops;
      const L = start + b;
      const V = L - Wg;
      profile.n[i] = Math.exp(lnN);
      profile.p[i] = Math.exp(lnP);
      profile.WL[i] = L;
      profile.WV[i] = V;
      profile.WFn[i] = L - UT * (lnNLT - lnN);
      profile.WFp[i] = V + UT * (lnNVT - lnP);
      profile.E[i] = field + bulk.field;
      profile.phi[i] = -b;
    }
    return profile;
  }

  return { regions, blocks, profile };
}

const OTHER: Partial<Record<Region["kind"], Region["kind"]>> = {
  n: "p",
  p: "n",
};

/** The pnp that was computed as this npn: the other carriers, and every sign turned */
export const asPnp = ({ regions, blocks, profile }: Layered): Layered => ({
  regions: regions.map(({ kind, ...edges }) => ({
    kind: OTHER[kind] ?? kind,
    ...edges,
  })),
  blocks: blocks.map(({ from, to, rho, fieldFrom, fieldTo }) => ({
    from,
    to,
    rho: -rho,
    fieldFrom: -fieldFrom,
    fieldTo: -fieldTo,
  })),
  profile(places) {
    const { n, p, WL, WV, WFn, WFp, E, phi } = profile(places);
    return {
      n: p,
      p: n,
      WL: negated(WV),
      WV: negated(WL),
      WFn: negated(WFp),
      WFp: negated(WFn),
      E: negated(E),
      phi: negated(phi),
    };
  },
});
