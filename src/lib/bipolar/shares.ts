import { clamp } from "~/lib/clamp";

import type { OperatingPoint } from "./operate";
import type { Shares } from "./state";

const LEAST_LOST = 0.05;

/** ① to ④ on one scale, so that equal currents look equal */
export function sharesOf(point: OperatingPoint): Shares {
  const { UjBE, UjBC, jE, jC, jnE, jnC, jLost } = point;
  const atEmitter = point.jpE + point.jRLZ;
  const atCollector = point.jpC + point.jgen;
  const isInverse = UjBC > UjBE;
  // What recombines in the zone lowers the emitter efficiency like the carriers sent back (p. 218).
  const [injected, back, other] = isInverse
    ? [-jnC, atCollector, atEmitter]
    : [jnE, atEmitter, atCollector];

  const largest = Math.max(
    Math.abs(jE),
    Math.abs(jC),
    Math.abs(injected) + Math.abs(back),
    Math.abs(other),
  );
  const share = (j: number) =>
    largest === 0 ? 0 : Math.min(1, Math.abs(j) / largest);
  const lost = injected === 0 ? 1 : clamp(jLost / injected);
  const isExaggerated = lost < LEAST_LOST;
  const recombined = Math.max(lost, LEAST_LOST) * share(injected);
  return {
    injected: share(injected) - recombined,
    back: Math.max(share(back), isExaggerated ? 0.05 : 0),
    recombined,
    other: Math.max(share(other), isExaggerated ? 0.04 : 0),
    isInverse,
    isExaggerated,
  };
}
