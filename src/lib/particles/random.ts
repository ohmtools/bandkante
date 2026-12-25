const scramble = (value: number) => {
  let h = Math.imul(value ^ (value >>> 16), 0x21f0aaad);
  h = Math.imul(h ^ (h >>> 15), 0x735a2d97);
  return h ^ (h >>> 15);
};

/** From 0 to 1, as if drawn at random, but always the same for the same whole numbers */
export const chance = (a: number, b: number, c: number) =>
  (scramble(scramble(scramble(a + 0x9e3779b9) + b) + c) >>> 0) / 2 ** 32;
