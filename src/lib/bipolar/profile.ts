import { negated } from "~/lib/mirror";
import {
  type Doped,
  excessAlong,
  excessAtEdge,
  exponentAt,
  placeIn,
} from "~/lib/physics";
import type { Layered, Profile, Region } from "~/lib/profile";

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
    const count = places.length;
    const array = () => new Float64Array(count);
    const [n, p, WL, WV, WFn, WFp, E, phi] = Array.from({ length: 8 }, array);

    const [VBE, VBC] = [zoneBE.barrier, zoneBC.barrier];
    const [lnNLT, lnNVT] = [NLT, NVT].map(Math.log);
    const start = UT * (lnNLT - Math.log(emitter.majority));

    const lnProduct = (Uj: number) =>
      2 * material.lnNi + exponentAt(material, Uj);
    /** From n·p = n_i²·e^(U_j/U_T): in reverse the sum with the excess would be 0. */
    const atEdge = ({ majority }: Doped, excess: number, Uj: number) =>
      Math.exp(lnProduct(Uj) - Math.log(majority + excess));
    const excessInEmitter = excessAtEdge(material, emitter.N, UjBE);
    const pE = atEdge(emitter, excessInEmitter, UjBE);
    const nE = atEdge(base, point.excessE, UjBE);
    const nC = atEdge(base, point.excessC, UjBC);
    const pC = atEdge(collector, point.excessInCollector, UjBC);

    const atBE = {
      V: VBE,
      lnP: Math.log(base.majority + point.excessE),
      lnN: Math.log(emitter.majority + excessInEmitter),
      above: 0,
    };
    const atBC = {
      V: VBC,
      lnP: Math.log(base.majority + point.excessC),
      lnN: Math.log(collector.majority + point.excessInCollector),
      above: 0,
    };
    // The edges lie above Boltzmann where the injection is strong, so that n·p = n_i²·e^(U_j/U_T).
    atBE.above = lnProduct(UjBE) + VBE / UT - atBE.lnP - atBE.lnN;
    atBC.above = lnProduct(UjBC) + VBC / UT - atBC.lnP - atBC.lnN;

    // What U_jBC has beyond U_D drops along ln n in the collector, so its Fermi level stays flat.
    const beyond = Math.max(0, UjBC - UDBC + VBC);
    const height = atBC.lnN - Math.log(collector.majority);
    const perLog = height > 0 ? beyond / height : 0;

    for (let i = 0; i < count; i++) {
      const x = places[i];
      let lnN: number;
      let lnP: number;
      let b: number;
      let field = 0;
      if (x < x1) {
        const c = minoritiesAlong(x, emitter.minority, pE, wE, emitter);
        lnP = ln(c);
        lnN = Math.log(emitter.majority + c - emitter.minority);
        b = 0;
      } else if (x >= x2 && x < x3) {
        const c = minoritiesAlong(x - x2, nE, nC, wB, base);
        lnN = ln(c);
        lnP = Math.log(base.majority + c - base.minority);
        b = VBE;
      } else if (x >= x4) {
        const d = x - x4;
        const c = minoritiesAlong(
          placeIn(d, wC),
          pC,
          collector.minority,
          wC,
          collector,
        );
        const more = collector.majority + c - collector.minority;
        lnP = ln(c);
        lnN = Math.log(more);
        b = VBE - VBC + perLog * (atBC.lnN - lnN);
        const slope = slopeAlong(d, point.excessInCollector, wC, collector.L);
        field = (perLog * slope) / more;
      } else {
        const {
          V,
          lnP: lnPAtBase,
          lnN: lnNOutside,
          above,
        } = x < x2 ? atBE : atBC;
        /** From the energy in the base down to that outside, 0 to V */
        let depth: number;
        if (x < junctionBE) {
          depth = VBE - parabola(zoneBE.Ea, steepnessE, x - x1);
          field = zoneBE.Ea + steepnessE * (x - x1);
        } else if (x < x2) {
          depth = parabola(0, steepnessB, x2 - x);
          field = steepnessB * (x2 - x);
        } else if (x < junctionBC) {
          depth = parabola(0, steepnessB, x - x3);
          field = -steepnessB * (x - x3);
        } else {
          depth = VBC - parabola(zoneBC.Eb, steepnessC, x4 - x);
          field = -zoneBC.Eb - steepnessC * (x4 - x);
        }
        b = VBE - depth;
        lnP = lnPAtBase - depth / UT + (above * depth) / V;
        lnN = lnNOutside - (V - depth) / UT + above * (1 - depth / V);
      }

      if (x < junctionBE) {
        b += ohmicE * x;
        field += ohmicE;
      } else if (x < junctionBC) {
        b += ohmicE * emitter.width + ohmicB * (x - junctionBE);
        field += ohmicB;
      } else {
        b += drop - ohmicC * (end - x);
        field += ohmicC;
      }

      const L = start + b;
      const V = L - Wg;
      n[i] = Math.exp(lnN);
      p[i] = Math.exp(lnP);
      WL[i] = L;
      WV[i] = V;
      WFn[i] = L - UT * (lnNLT - lnN);
      WFp[i] = V + UT * (lnNVT - lnP);
      E[i] = field;
      phi[i] = -b;
    }
    return { n, p, WL, WV, WFn, WFp, E, phi };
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
