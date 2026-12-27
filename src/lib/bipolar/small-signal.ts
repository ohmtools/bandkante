import { type OperatingPoint, operate } from "./operate";
import type { Transistor } from "./transistor";

/** Per cm² of junction */
export interface SmallSignal {
  gm: number;
  rBE: number;
  beta0: number;
  CD: number;
  /** Of the depletion zone at the emitter */
  CsBE: number;
  fbeta: number;
  /** Where |β| has fallen to 1: about β₀·f_β, nowhere without a gain above 1 */
  fT?: number;
}

const STEP = 1e-4;

/** Both voltages move together, so U_BC stays: without the Early effect. The gain is that of the emitter's junction. */
export function smallSignalAt(
  transistor: Transistor,
  point: OperatingPoint,
): SmallSignal {
  const { UBE, UCE, wDiffusion, zoneBE, jC } = point;
  const next = operate(transistor, UBE + STEP, UCE + STEP);
  const gm = (next.jC - jC) / STEP;
  const arriving = (next.jArriving - point.jArriving) / STEP;
  const rBE = STEP / (next.jIntoBase - point.jIntoBase);
  const beta0 = arriving * rBE;
  const CD = (arriving * wDiffusion ** 2) / (2 * transistor.base.D);
  const CsBE = transistor.material.eps / zoneBE.w;
  const fbeta = 1 / (2 * Math.PI * rBE * (CD + CsBE));
  const fT = beta0 > 1 ? fbeta * Math.sqrt(beta0 ** 2 - 1) : undefined;
  return { gm, rBE, beta0, CD, CsBE, fbeta, fT };
}

const WIDER = 0.01;

/**
 * The Early voltage, from the current through the base alone. There is none unless the
 * collector blocks, nor shortly before punch-through, where the tangent meets the axis at U_CE > 0.
 */
export function earlyVoltage(
  transistor: Transistor,
  { UBE, UCE, jnC, isPunched }: OperatingPoint,
): number | undefined {
  if (UBE <= 0 || UBE >= UCE || isPunched) return undefined;
  const wider = operate(transistor, UBE, UCE + WIDER);
  const slope = (wider.jnC - jnC) / WIDER;
  const Uea = jnC / slope - UCE;
  return !wider.isPunched && slope > 0 && Uea > 0 ? Uea : undefined;
}
