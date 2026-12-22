export const SIMS = ['crystal', 'junction', 'bipolar', 'mosfet'] as const
export type Sim = (typeof SIMS)[number]
