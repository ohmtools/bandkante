import { majorities, type MaterialAt } from "./material";

/** A depletion zone between the sides a and b, widths in cm, fields as magnitudes in V/cm */
export interface Zone {
  /** Voltage across it, V */
  barrier: number;
  w: number;
  wa: number;
  wb: number;
  Emax: number;
  /** Field at the contacts: 0 unless the zone reaches them */
  Ea: number;
  Eb: number;
  isAtContact: boolean;
}

/** Doping of one side and how far the zone may spread there: to its contact, or without end */
export interface Side {
  N: number;
  room: number;
}

/** What is left of a barrier at any voltage, V */
export const LEAST_BARRIER = 1e-3;

export const builtInVoltage = (m: MaterialAt, NA: number, ND: number) =>
  m.UT *
  (Math.log(majorities(NA, m.ni)) +
    Math.log(majorities(ND, m.ni)) -
    2 * m.lnNi);

/** The zone for the voltage `U` across it. Where it reaches a contact, the rest is a uniform field. */
export function zoneBetween(
  { eps, q }: Pick<MaterialAt, "eps" | "q">,
  U: number,
  a: Side,
  b: Side,
): Zone {
  const barrier = Math.max(U, LEAST_BARRIER);
  const perCharge = eps / q;
  const twice = 2 * perCharge * barrier;

  const free = Math.sqrt(twice * (1 / a.N + 1 / b.N));
  let wa = (free * b.N) / (a.N + b.N);
  let wb = (free * a.N) / (a.N + b.N);
  if (wa <= a.room && wb <= b.room)
    return {
      barrier,
      w: wa + wb,
      wa,
      wb,
      Emax: (a.N * wa) / perCharge,
      Ea: 0,
      Eb: 0,
      isAtContact: false,
    };

  if (wb > b.room) {
    wb = b.room;
    wa = besideFull(twice, a, b);
  } else {
    wa = a.room;
    wb = besideFull(twice, b, a);
  }
  const isFullOfA = wa >= a.room;
  const isFullOfB = wb >= b.room;
  wa = Math.min(wa, a.room);
  wb = Math.min(wb, b.room);

  const chargeA = (a.N * wa) / perCharge;
  const chargeB = (b.N * wb) / perCharge;
  const Emax =
    isFullOfA && isFullOfB
      ? (twice / perCharge + chargeA * wa + chargeB * wb) / (2 * (wa + wb))
      : isFullOfB
        ? chargeA
        : chargeB;
  return {
    barrier,
    w: wa + wb,
    wa,
    wb,
    Emax,
    Ea: isFullOfA ? Emax - chargeA : 0,
    Eb: isFullOfB ? Emax - chargeB : 0,
    isAtContact: true,
  };
}

/** Width in `side` while the zone fills `full` up to its contact */
const besideFull = (twice: number, side: Side, full: Side) => {
  const more = (full.N * full.room ** 2 + twice) / side.N;
  return more / (full.room + Math.sqrt(full.room ** 2 + more));
};

/** The zone of a Schottky contact: a is the metal, `side` the semiconductor. */
export function zoneAtMetal(
  { eps, q }: Pick<MaterialAt, "eps" | "q">,
  U: number,
  side: Side,
): Zone {
  const barrier = Math.max(U, LEAST_BARRIER);
  const perCharge = eps / q;
  const free = Math.sqrt((2 * perCharge * barrier) / side.N);
  const isAtContact = free > side.room;
  const w = isAtContact ? side.room : free;
  const charge = (side.N * w) / perCharge;
  const Eb = isAtContact ? barrier / w - charge / 2 : 0;
  const Emax = Eb + charge;
  return { barrier, w, wa: 0, wb: w, Emax, Ea: 0, Eb, isAtContact };
}
