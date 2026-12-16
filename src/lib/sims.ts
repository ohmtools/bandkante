/** Die vier Simulationen in der Reihenfolge der Tabs; ein Wechsel nach rechts kommt von rechts. */
export const SIMS = ['crystal', 'junction', 'bipolar', 'mosfet'] as const
export type Sim = (typeof SIMS)[number]
