import type { Constants } from "~/lib/constants";
import type { Values } from "~/lib/device";
import { isMirrored } from "~/lib/mirror";

import { capacitancesOf } from "./capacitance";
import { type Channel, channelOf } from "./channel";
import { asPfet, pictureOf } from "./picture";
import type { MosfetCase, MosfetState } from "./state";
import { type Settings, type Transistor, transistorOf } from "./transistor";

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

export function valuesOf(
  fet: Transistor,
  { a, m, isSwapped, current, gm }: Channel,
  { dox, UGS, UDS, UBS }: Settings,
  { jG0, UG0, dox0, ddox }: Constants,
) {
  // All of it lies across the oxide here (p. 282); in the picture of the bands the silicon takes its part.
  const Uox = UGS - Math.min(UDS, 0);
  const IBD = fet.diode(UBS - UDS);
  /** The name says whether source and drain have swapped. */
  const overdrive: Pick<Values, "a" | "aRev"> = isSwapped ? { aRev: a } : { a };
  return {
    UT: fet.UT,
    Cox: fet.Cox,
    CoxTotal: fet.CoxTotal,
    phib300: fet.phib300,
    gammaBody: fet.gamma,
    sigmaD: fet.sigma,
    Ut0: fet.Ut0,
    Uth: fet.threshold(UBS, Math.max(UDS, 0)),
    ...overdrive,
    UDSsat: Math.max(a, 0),
    m,
    K: fet.K,
    lambdaM: fet.lambda,
    Ich: current,
    IBD,
    ID: current - IBD,
    gm,
    Uox,
    Eox: Uox / dox,
    // Without a voltage nothing flows, not even through no oxide at all.
    jG: Uox && jG0 * (Uox / UG0) ** 2 * 10 ** ((dox0 - dox) / ddox),
  } satisfies Values;
}

export function solve(settings: Settings, constants: Constants): MosfetState {
  const { L, UDS, UBS } = settings;
  const fet = transistorOf(settings, constants);
  const { UT } = fet;
  const channel = channelOf(fet, settings);
  const { a, m, isSwapped } = channel;
  const picture = pictureOf(fet, channel, settings);
  return {
    simulation: "mosfet",
    settings,
    constants,
    case: caseOf(settings, channel, constants),
    values: valuesOf(fet, channel, settings, constants),
    tau: L ** 2 / (fet.mu * Math.max(a, 4 * UT)),
    pinchedOff: isSwapped ? 0 : channel.pinchedOff,
    swing: m * UT * Math.LN10,
    IBS: fet.diode(UBS),
    capacitances: capacitancesOf(fet, channel, UDS - UBS, constants),
    ...(isMirrored(settings) ? asPfet(picture) : picture),
  };
}
