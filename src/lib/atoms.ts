const LEVEL = { p: 0.37, s: 0.575 };

/** As on p. 24 of the notes, from r₀ to atoms far apart: distance, then both ends of the upper and of the lower levels */
const PLACES = [
  [0, 0.03, 0.305, 0.765, 0.955],
  [0.07, 0.065, 0.35, 0.745, 0.95],
  [0.2, 0.16, 0.42, 0.6, 0.895],
  [0.37, 0.25, 0.475, 0.475, 0.775],
  [0.46, 0.3, 0.475, 0.475, 0.71],
  [0.67, 0.345, 0.39, 0.565, 0.615],
  [0.89, LEVEL.p, LEVEL.p, LEVEL.s, LEVEL.s],
  [1, LEVEL.p, LEVEL.p, LEVEL.s, LEVEL.s],
] as const;
/** Nearer than here a gap parts them in another way: into the two bands. */
const GAP_OPENS = PLACES[3][0];
const ATOMS = 12;

function endsAt(distance: number) {
  const next = Math.max(
    1,
    PLACES.findIndex(([place]) => place >= distance),
  );
  const [near, far] = [PLACES[next - 1], PLACES[next]];
  const share = (distance - near[0]) / (far[0] - near[0]);
  return near.map((y, i) => y + share * (far[i] - y));
}

/**
 * The levels at a distance of the atoms from 0 to 1, from the top down, W upwards, in a picture of this height.
 * Far apart all atoms have the same two; nearer these spread until they meet, and then the gap opens.
 */
export function levelsOf(distance: number, height: number) {
  const [, ...ends] = endsAt(distance);
  const areBands = distance < GAP_OPENS;
  const bundle = <Name extends string>(
    name: Name,
    top: number,
    end: number,
  ) => ({
    name,
    level: ((top + end) / 2) * height,
    lines: Array.from(
      { length: ATOMS },
      (_, i) => (top + ((end - top) * i) / (ATOMS - 1)) * height,
    ),
  });
  return [
    bundle(areBands ? "conductionBand" : "3p", ends[0], ends[1]),
    bundle(areBands ? "valenceBand" : "3s", ends[2], ends[3]),
  ] as const;
}
