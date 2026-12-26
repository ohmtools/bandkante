/** 3s and 3p levels of twelve atoms: from the top down, W upwards */
const BUNDLES = [
  { name: "3p", level: 0.33, direction: -1 },
  { name: "3s", level: 0.67, direction: 1 },
] as const;
const ATOMS = 12;

/**
 * The levels at a distance of the atoms from 0 to 1, in a picture of this height. Far apart all atoms have the
 * same two, close together they are two bands with a gap between them.
 */
export const levelsOf = (distance: number, height: number) =>
  BUNDLES.map(({ name, level, direction }) => ({
    name,
    level: level * height,
    lines: Array.from({ length: ATOMS }, (_, i) => {
      const split = (i / (ATOMS - 1) - 0.5) * 50 + 18 * direction;
      return level * height + (split * (1 - distance) ** 2 * height) / 150;
    }),
  }));
