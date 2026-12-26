import type { Transistor, Voltages } from "./transistor";

/** The channel, seen from the end that conducts: with U_DS < 0 drain and source have swapped. */
export interface Channel {
  isSwapped: boolean;
  /** |U_DS| */
  U: number;
  /** Overdrive at this end: how far the gate is above the threshold there */
  a: number;
  m: number;
  /** I_ch from drain to source, A, and its slope over U_GS */
  current: number;
  gm: number;
  /** Length that is pinched off, cm */
  pinchedOff: number;
  /** Mobile charge per area over the channel's voltage `rise`, As/cm² */
  chargeAt(rise: number): number;
  /** Voltage of the channel over that of this end, at a share of the length from it */
  riseAt(share: number): number;
}

/** F(u) = scale·ln(1 + e^(u/scale)): u far above the threshold, exponential below */
const smooth = (u: number, scale: number) =>
  Math.max(u, 0) + scale * Math.log1p(Math.exp(-Math.abs(u) / scale));

const slopeOfSmooth = (u: number, scale: number) =>
  1 / (1 + Math.exp(-u / scale));

export function channelOf(fet: Transistor, voltages: Voltages): Channel {
  const { UT, Cox, K, lambda, L } = fet;
  const isSwapped = voltages.UDS < 0;
  const U = Math.abs(voltages.UDS);
  const UGS = voltages.UGS + (isSwapped ? U : 0);
  const UBS = voltages.UBS + (isSwapped ? U : 0);

  const a = UGS - fet.threshold(UBS, U);
  const m = fet.subthresholdFactor(UBS);
  const scale = 2 * m * UT;
  const [near, far] = [smooth(a, scale), smooth(a - U, scale)];
  const strength = (isSwapped ? -K : K) * (1 + lambda * U);
  const slope =
    near * slopeOfSmooth(a, scale) - far * slopeOfSmooth(a - U, scale);

  const pinchedOff = U > near ? Math.min(L / 2, L * lambda * (U - near)) : 0;
  const open = 1 - pinchedOff / L;
  const atOpenEnd = Math.min(U, near);
  const span = atOpenEnd * (2 * near - atOpenEnd);
  return {
    isSwapped,
    U,
    a,
    m,
    current: (strength / 2) * (near - far) * (near + far),
    gm: strength * slope,
    pinchedOff,
    chargeAt: (rise) => Cox * Math.max(0, near - rise),
    riseAt: (share) =>
      share <= open
        ? near - Math.sqrt(Math.max(0, near ** 2 - (share / open) * span))
        : near + ((U - near) * (share - open)) / (1 - open),
  };
}
