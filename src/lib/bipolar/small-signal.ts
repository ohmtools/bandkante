import { type OperatingPoint, operate } from "./operate";
import type { Transistor } from "./transistor";

/** Per cm² of junction */
export interface SmallSignal {
  gm: number;
  rBE: number;
  beta0: number;
  CD: number;
  /** Capacitances of the depletion zones */
  CsBE: number;
  CsBC: number;
  fbeta: number;
  fT: number;
}

const STEP = 1e-4;

/** Both voltages move together, so U_BC stays: without the Early effect. */
export function smallSignalAt(
  transistor: Transistor,
  point: OperatingPoint,
): SmallSignal {
  const { UBE, UCE, wDiffusion, zoneBE, zoneBC, jB, jC } = point;
  const next = operate(transistor, UBE + STEP, UCE + STEP);
  const gm = (next.jC - jC) / STEP;
  const rBE = STEP / (next.jB - jB);
  const beta0 = gm * rBE;
  const CD = (gm * wDiffusion ** 2) / (2 * transistor.base.D);
  const CsBE = transistor.material.eps / zoneBE.w;
  const CsBC = transistor.material.eps / zoneBC.w;
  const fbeta = 1 / (2 * Math.PI * rBE * (CD + CsBE + CsBC));
  return { gm, rBE, beta0, CD, CsBE, CsBC, fbeta, fT: beta0 * fbeta };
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
