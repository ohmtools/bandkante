/** The names of all that hold, in their order */
export const holding = <Name extends string>(all: Record<Name, boolean>) =>
  (Object.keys(all) as Name[]).filter((name) => all[name]);

/** The two on the card: last comes what holds for whole ranges of settings and says little about this one. */
export function onCard<Hint>(
  hints: readonly Hint[],
  usual: readonly NoInfer<Hint>[],
) {
  const rank = (hint: Hint) => Number(usual.includes(hint));
  return hints.toSorted((a, b) => rank(a) - rank(b)).slice(0, 2);
}
