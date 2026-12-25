import { expect, it } from "vitest";

import { settingsWith } from "./parameters";
import {
  COLOURS,
  freeColour,
  isSameShadow,
  refusalOf,
  type Shadow,
} from "./shadows";

const frozen = (U: number, constants = {}) => ({
  params: settingsWith("junction", { U }),
  constants,
});
const add = (shadows: readonly Shadow[], U: number): Shadow[] => [
  ...shadows,
  { id: String(U), ...frozen(U), color: freeColour(shadows) },
];

it("takes two for the same whatever the order of their keys, and up to a rounding", () => {
  const { params } = frozen(0.4);
  const turned = Object.fromEntries(Object.entries(params).toReversed());
  const one = { params, constants: { Wg_Si: 1.1, q: 1.6e-19 } };
  expect(
    isSameShadow(one, {
      params: { ...turned, U: 0.4 * (1 + 1e-12) } as typeof params,
      constants: { q: 1.6e-19, Wg_Si: 1.1 },
    }),
  ).toBe(true);
  expect(isSameShadow(one, { params, constants: { Wg_Si: 1.1 } })).toBe(false);
  expect(
    isSameShadow(frozen(0), {
      params: settingsWith("junction", { lamp: 0.6 }),
      constants: {},
    }),
  ).toBe(false);
});

it("refuses a duplicate and a seventh, and names a duplicate as such also then", () => {
  let shadows: Shadow[] = [];
  for (const U of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) {
    expect(refusalOf(shadows, frozen(U))).toBeUndefined();
    shadows = add(shadows, U);
  }
  expect(refusalOf(shadows, frozen(0.6))).toBe("shadowsFull");
  expect(refusalOf(shadows, frozen(0.5))).toBe("shadowExists");
});

it("gives each colour once, one that is free again next", () => {
  let shadows: Shadow[] = [];
  for (const U of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) shadows = add(shadows, U);
  expect(shadows.map(({ color }) => color)).toEqual(COLOURS.slice(0, 6));
  const [first, , ...others] = shadows;
  expect(freeColour([first, ...others])).toBe("teal");
});
