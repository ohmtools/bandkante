import { expect, it } from "vitest";

import { settingsWith } from "./parameters";
import {
  COLOURS,
  differencesOf,
  freeColour,
  isSameShadow,
  refusalOf,
  restored,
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

it("brings deleted ones back to their places, but no duplicate and no seventh", () => {
  let all: Shadow[] = [];
  for (const U of [0, 0.1, 0.2]) all = add(all, U);
  const [a, b, c] = all as [Shadow, Shadow, Shadow];
  expect(restored([a, c], [b], all)).toEqual(all);
  expect(restored([b], [a], [a, b])).toEqual([a, b]);
  expect(restored([], all, all)).toEqual(all);
  expect(restored(all, [b], all)).toEqual(all);
  const again = { ...b, id: "again" };
  expect(restored([again], [b], all)).toEqual([again]);
  let others: Shadow[] = [];
  for (const U of [0.3, 0.4, 0.5, 0.6, 0.7]) others = add(others, U);
  expect(restored(others, [a, b], all).map(({ id }) => id)).toEqual(
    [...others, a].map(({ id }) => id),
  );
});

it("tells one that comes back from one that was frozen since: no two shadows of one colour", () => {
  const before = add(add([], 0), 0.1);
  const [first, second] = before as [Shadow, Shadow];
  const since = add([second], 0.2);
  const all = restored(since, [first], before);
  expect(all.map(({ id }) => id)).toEqual(["0", "0.1", "0.2"]);
  const colours = all.map(({ color }) => color);
  expect(new Set(colours).size, colours.join()).toBe(3);
});

it("gives each colour once, one that is free again next", () => {
  let shadows: Shadow[] = [];
  for (const U of [0, 0.1, 0.2, 0.3, 0.4, 0.5]) shadows = add(shadows, U);
  expect(shadows.map(({ color }) => color)).toEqual(COLOURS.slice(0, 6));
  const [first, , ...others] = shadows;
  expect(freeColour([first, ...others])).toBe("teal");
});

it("says in what a shadow differs from now, with the symbols and signs that are shown", () => {
  const none = {};
  const shadow = {
    params: settingsWith("junction", {
      material: "Ge",
      metal: true,
      ND: 1e16,
      U: 0.25,
      lamp: 0.6,
    }),
    constants: { q: 1.6e-19 },
  };
  const now = { params: settingsWith("junction", {}), constants: none };
  expect(differencesOf("junction", shadow, now, "de")).toEqual([
    "Ge",
    { symbol: "N_D", value: "10¹⁶ cm⁻³" },
    "Metall",
    { symbol: "U", value: "250 mV" },
    "Ort der Lampe",
    "andere Konstanten",
  ]);
  expect(differencesOf("junction", now, shadow, "en")).toContain("p region");
  expect(differencesOf("junction", now, now, "de")).toEqual([]);

  const [pfet, nfet] = [
    settingsWith("mosfet", { type: "pfet", NA: 1e16, UDS: 0.5, cut: 0.1 }),
    settingsWith("mosfet", {}),
  ].map((params) => ({ params, constants: none }));
  expect(differencesOf("mosfet", pfet, nfet, "de")).toEqual([
    "pFET",
    { symbol: "N_D", value: "10¹⁶ cm⁻³" },
    { symbol: "U_DS", value: "−500 mV" },
    "Ort des Schnitts",
  ]);
});
