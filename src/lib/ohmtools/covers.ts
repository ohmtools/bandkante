// ohmtools/design: solid/src/lib/ohmtools/covers.ts (copied by `ohmtools-design add`, do not edit)
/** Something that covers the shell */
export type Covering = {
  /** The number of its opening */
  order: number;
  as: "page" | "sheet" | "dialog";
};

/** Of several exactly one is on top and can be used: the one opened last. */
export const topmost = (covers: readonly Covering[]): Covering | undefined =>
  covers.toSorted((one, other) => one.order - other.order).at(-1);

/** The sheet that came as another one went: the two must not slide past each other. */
export const inPlaceOfSheet = (
  before: readonly Covering[],
  now: readonly Covering[],
) => {
  const sheetsWithout = (
    some: readonly Covering[],
    others: readonly Covering[],
  ) =>
    some.filter(
      (one) =>
        one.as === "sheet" && !others.some(({ order }) => order === one.order),
    );
  return sheetsWithout(before, now).length > 0
    ? sheetsWithout(now, before)[0]
    : undefined;
};
