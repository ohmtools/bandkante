/** Where pairs arise under the lamp, edges in cm; without `isStrongEnough` its photons pass through. */
export interface LitPart {
  from: number;
  to: number;
  isStrongEnough: boolean;
}

/** Light that creates pairs */
export const isLit = ({ light }: { light: LitPart | null }) =>
  !!light?.isStrongEnough;
