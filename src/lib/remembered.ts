/** `compute`, which gives its last result again as long as `partsOf` finds the same in what it is given */
export function remembered<Given, Result>(
  partsOf: (given: Given) => readonly unknown[],
  compute: (given: Given) => Result,
) {
  let last: { parts: readonly unknown[]; result: Result } | undefined;
  return (given: Given): Result => {
    const parts = partsOf(given);
    const isSame = last?.parts.every((part, i) => part === parts[i]);
    if (!last || !isSame) last = { parts, result: compute(given) };
    return last.result;
  };
}
