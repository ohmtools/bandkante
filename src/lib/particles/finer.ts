/** So many dots are drawn where the logarithm of a density or a current counts one. */
export const FINER = 16;

/** Whole dots on the screen: a fraction is rounded up. */
export const numberOf = (count: number) => Math.ceil(count * FINER);
