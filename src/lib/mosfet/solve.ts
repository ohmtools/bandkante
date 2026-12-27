import { clamp } from "~/lib/clamp";
import type { Constants } from "~/lib/constants";
import { debyeLength } from "~/lib/physics";

import { capacitancesOf } from "./capacitance";
import { type Channel, channelOf } from "./channel";
import type { MosfetCase, MosfetState } from "./state";
import { bendingBy, surfaceAt } from "./surface";
import { type Settings, transistorOf } from "./transistor";

/** cm: what is shown of a substrate with hardly a depletion zone */
const LEAST_ZONE = 10e-7;
const LEAST_DEPTH = 0.3e-4;

/** How far the step of the bands reaches into source and drain, in lengths of the channel */
const STEP = 1 / 6;
/** From 0 to 1 without a corner */
const smoothStep = (share: number) => share * share * (3 - 2 * share);

function caseOf(
  { UDS, UBS }: Settings,
  { a }: Channel,
  { thSubDiode, thPinchLo, thPinchHi }: Constants,
): MosfetCase {
  if (UBS - UDS > thSubDiode) return "subDiode";
  if (a <= 0) return "cutoff";
  if (UDS < 0) return "swapped";
  if (UDS >= thPinchLo * a && UDS <= thPinchHi * a) return "pinch";
  return UDS < a ? "triode" : "saturation";
}

export function solve(settings: Settings, constants: Constants): MosfetState {
  const { type, NA, dox, L, UGS, UDS, UBS, cut } = settings;
  const { jG0, UG0, dox0, ddox } = constants;
  const fet = transistorOf(settings, constants);
  const channel = channelOf(fet, settings);
  const { UT, Wg, NLT, NVT, lnNi, eps, q, phib, sigma } = fet;
  const { a, m, isSwapped } = channel;

  // The field of the drain bends the bands as far as the gate voltage by which it lowers the threshold.
  const UGB = UGS - UBS;
  const overFlatBand = UGB - fet.UFB + sigma * channel.U;
  const psiAt = (UCB: number) => bendingBy(overFlatBand, 2 * phib + UCB, fet);
  const voltageAt = (place: number) =>
    Math.min(UDS, 0) + channel.riseAt(isSwapped ? 1 - place : place);

  // All of it lies across the oxide here (p. 282); in the picture of the bands the silicon takes its part.
  const Uox = UGS - Math.min(UDS, 0);
  const IBD = fet.diode(UBS - UDS);

  const UCB = voltageAt(cut) - UBS;
  const phi = 2 * phib + UCB;
  const psiCut = psiAt(UCB);
  const lnMinorities = 2 * lnNi - Math.log(NA);
  const electronsAt = (psi: number) =>
    Math.exp(lnMinorities + (psi - UCB) / UT);
  const holesAt = (psi: number) => NA * Math.exp(-psi / UT);

  const isPfet = type === "pfet";
  const sign = isPfet ? -1 : 1;
  /** From W_F in the substrate to the edge of its majorities */
  const distance = UT * Math.log((isPfet ? NLT : NVT) / NA);
  const [WL0, WV0] = isPfet
    ? [distance, distance - Wg]
    : [Wg - distance, -distance];
  /** Of the channel's carriers from the source to the edge of their band below the gate, without any bending */
  const barrierWithout = Wg - distance - UBS;
  /** The edges as shown where the bands are bent by ψ */
  const bandsAt = (psi: Float64Array) => ({
    WL: psi.map((value) => WL0 - sign * value),
    WV: psi.map((value) => WV0 - sign * value),
  });

  const zone =
    psiCut > 0
      ? Math.sqrt((2 * eps * Math.min(psiCut, Math.max(phi, UT))) / (q * NA))
      : 0;
  const LD = debyeLength(fet, NA);
  const psiBelow = (y: number) => {
    if (psiCut <= 0) return psiCut * Math.exp(-y / LD);
    return y < zone ? psiCut * (1 - y / zone) ** 2 : 0;
  };

  return {
    simulation: "mosfet",
    settings,
    constants,
    case: caseOf(settings, channel, constants),
    values: {
      UT,
      Cox: fet.Cox,
      CoxTotal: fet.CoxTotal,
      phib300: fet.phib300,
      gammaBody: fet.gamma,
      sigmaD: sigma,
      Ut0: fet.Ut0,
      Uth: fet.threshold(UBS, Math.max(UDS, 0)),
      [isSwapped ? "aRev" : "a"]: a,
      UDSsat: Math.max(a, 0),
      m,
      K: fet.K,
      lambdaM: fet.lambda,
      Ich: channel.current,
      IBD,
      ID: channel.current - IBD,
      gm: channel.gm,
      Uox,
      Eox: Uox / dox,
      // Without a voltage nothing flows, not even through no oxide at all.
      jG: Uox && jG0 * (Uox / UG0) ** 2 * 10 ** ((dox0 - dox) / ddox),
    },
    tau: L ** 2 / (fet.mu * Math.max(a, 4 * UT)),
    surface: {
      state: surfaceAt(psiCut, phi, phib, UT),
      psi: sign * psiCut,
      n: isPfet ? holesAt(psiCut) : electronsAt(psiCut),
      p: isPfet ? electronsAt(psiCut) : holesAt(psiCut),
    },
    pinchedOff: isSwapped ? 0 : channel.pinchedOff,
    swing: m * UT * Math.LN10,
    IBS: fet.diode(UBS),
    capacitances: capacitancesOf(fet, channel, UDS - UBS, constants),
    along(place) {
      const U = Float64Array.from(place, voltageAt);
      const psi = U.map((value) => psiAt(value - UBS));
      return {
        U: U.map((value) => sign * value),
        QK: U.map((value) => channel.chargeAt(value - Math.min(UDS, 0))),
        psi: psi.map((value) => sign * value),
      };
    },
    bandsAlong(place) {
      // Of the band that the carriers of the channel move in
      const edge = Float64Array.from(place, (at) => {
        const inChannel = clamp(at);
        const psi = psiAt(voltageAt(inChannel) - UBS);
        // Source and drain are doped so highly that their edge lies at their Fermi level (p. 298 to 304).
        const outside = at < 0 ? 0 : -UDS;
        const share = smoothStep(clamp(Math.abs(at - inChannel) / STEP));
        const barrier = barrierWithout - psi;
        return sign * (barrier + share * (outside - barrier));
      });
      return isPfet
        ? { WL: edge.map((W) => W + Wg), WV: edge }
        : { WL: edge, WV: edge.map((W) => W - Wg) };
    },
    across: {
      depth: Math.max(3 * Math.max(zone, LEAST_ZONE), 6 * LD, LEAST_DEPTH),
      WF: 0,
      WFn: -sign * UCB,
      WFGate: -sign * UGB,
      Uox: sign * (UGB - fet.UFB - psiCut),
      at(y) {
        const psi = Float64Array.from(y, psiBelow);
        const [electrons, holes] = [psi.map(electronsAt), psi.map(holesAt)];
        return {
          n: isPfet ? holes : electrons,
          p: isPfet ? electrons : holes,
          ...bandsAt(psi),
        };
      },
    },
  };
}
