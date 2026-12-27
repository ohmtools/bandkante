import { clamp } from "~/lib/clamp";
import { negated } from "~/lib/mirror";
import { mix, smooth } from "~/lib/mix";
import { debyeLength } from "~/lib/physics";

import type { Channel } from "./channel";
import type { MosfetState } from "./state";
import { bendingBy, surfaceAt } from "./surface";
import type { Settings, Transistor } from "./transistor";

/** What is drawn of the silicon below the gate */
type Picture = Pick<MosfetState, "surface" | "along" | "bandsAlong" | "across">;

/** cm: what is shown of a substrate with hardly a depletion zone */
const LEAST_ZONE = 10e-7;
const LEAST_DEPTH = 0.3e-4;

/** How far the step of the bands reaches into source and drain, in lengths of the channel */
const STEP = 1 / 6;

/** Of the nFET; `asPfet` turns it. */
export function pictureOf(
  fet: Transistor,
  channel: Channel,
  { NA, UGS, UDS, UBS, cut }: Settings,
): Picture {
  const { UT, Wg, NVT, lnNi, eps, q, phib } = fet;

  // The field of the drain bends the bands as far as the gate voltage by which it lowers the threshold.
  const UGB = UGS - UBS;
  const overFlatBand = UGB - fet.UFB + fet.sigma * channel.U;
  const psiAt = (UCB: number) => bendingBy(overFlatBand, 2 * phib + UCB, fet);
  const voltageAt = (place: number) =>
    Math.min(UDS, 0) + channel.riseAt(channel.isSwapped ? 1 - place : place);

  const UCB = voltageAt(cut) - UBS;
  const phi = 2 * phib + UCB;
  const psiCut = psiAt(UCB);
  const lnMinorities = 2 * lnNi - Math.log(NA);
  const electronsAt = (psi: number) =>
    Math.exp(lnMinorities + (psi - UCB) / UT);
  const holesAt = (psi: number) => NA * Math.exp(-psi / UT);

  /** From W_F in the substrate to its valence band, and to its conduction band */
  const toWV = UT * Math.log(NVT / NA);
  const toWL = Wg - toWV;
  /** From the threshold on it stays as deep as it is (supplement p. 74). */
  const zoneAt = (psi: number, UCB: number) => {
    const deepest = Math.max(2 * phib + UCB, UT);
    return Math.sqrt(
      (2 * eps * Math.min(Math.max(0, psi), deepest)) / (q * NA),
    );
  };
  const zone = zoneAt(psiCut, UCB);
  const LD = debyeLength(fet, NA);
  const psiBelow = (y: number) => {
    if (psiCut <= 0) return psiCut * Math.exp(-y / LD);
    return y < zone ? psiCut * (1 - y / zone) ** 2 : 0;
  };

  return {
    surface: {
      state: surfaceAt(psiCut, phi, phib, UT),
      psi: psiCut,
      n: electronsAt(psiCut),
      p: holesAt(psiCut),
    },
    along(place) {
      const U = Float64Array.from(place, voltageAt);
      const psi = U.map((value) => psiAt(value - UBS));
      return {
        U,
        QK: U.map((value) => channel.chargeAt(value - Math.min(UDS, 0))),
        psi,
        zone: psi.map((value, i) => zoneAt(value, U[i] - UBS)),
      };
    },
    bandsAlong(place) {
      const WL = Float64Array.from(place, (at) => {
        const inChannel = clamp(at);
        // Source and drain are doped so highly that their edge lies at their Fermi level (p. 298 to 304).
        const outside = at < 0 ? 0 : -UDS;
        const share = smooth(Math.abs(at - inChannel) / STEP);
        const barrier = toWL - UBS - psiAt(voltageAt(inChannel) - UBS);
        // Where the channel is open its edge lies there, too.
        const inside = Math.max(barrier, -voltageAt(inChannel));
        return mix(inside, outside, share);
      });
      return { WL, WV: WL.map((W) => W - Wg) };
    },
    across: {
      depth: Math.max(3 * Math.max(zone, LEAST_ZONE), 6 * LD, LEAST_DEPTH),
      WF: 0,
      WFn: -UCB,
      WFGate: -UGB,
      Uox: UGB - fet.UFB - psiCut,
      at(y) {
        const psi = Float64Array.from(y, psiBelow);
        return {
          n: psi.map(electronsAt),
          p: psi.map(holesAt),
          WL: psi.map((value) => toWL - value),
          WV: psi.map((value) => -toWV - value),
        };
      },
    },
  };
}

const turnedBands = ({ WL, WV }: { WL: Float64Array; WV: Float64Array }) => ({
  WL: negated(WV),
  WV: negated(WL),
});

/** The pFET that was computed as this nFET: the other carriers, and every sign turned */
export const asPfet = (picture: Picture): Picture => {
  const { surface, along, bandsAlong, across } = picture;
  return {
    surface: { ...surface, psi: -surface.psi, n: surface.p, p: surface.n },
    along(place) {
      const { U, psi, ...rest } = along(place);
      return { ...rest, U: negated(U), psi: negated(psi) };
    },
    bandsAlong: (place) => turnedBands(bandsAlong(place)),
    across: {
      ...across,
      WFn: -across.WFn,
      WFGate: -across.WFGate,
      Uox: -across.Uox,
      at(y) {
        const { n, p, ...bands } = across.at(y);
        return { n: p, p: n, ...turnedBands(bands) };
      },
    },
  };
};
