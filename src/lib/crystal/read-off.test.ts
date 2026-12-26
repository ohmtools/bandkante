import { describe, expect, test } from "vitest";

import { readOff } from "~/lib/numbers";
import { expectClose } from "../../../test/reference";

import { readAt, rowsOf } from "./read-off";
import { changed, type Given, solved } from "./testing";

const read = (given: Given, lens: "bands" | "densities", share: number) => {
  const state = solved(given);
  return readAt(state, lens, share * state.settings.length).map(
    ([name, value]) => `${name} = ${readOff(name, value)}`,
  );
};

describe("the read head", () => {
  test("in the bands: densities, field, distance to W_F", () => {
    expect(read({ U: 5 }, "bands", 0.7)).toEqual([
      "n = 9,99·10¹⁵ cm⁻³",
      "p = 22\u202f500 cm⁻³",
      "E = 167 V/cm",
      "W_L − W_F = 0,226 eV",
    ]);
    expect(read({ light: 0.3 }, "bands", 0.5).at(-1)).toMatch(/^W_L − W_Fn = /);
  });

  test("in the densities under light: the electrons that diffuse, towards the lamp", () => {
    const at = (share: number) =>
      read({ light: 0.3, tau0: 1e-6 }, "densities", share).at(-1);
    expect(at(0.3)).toMatch(/^j_n,diff = 0,\d+ A\/cm²$/);
    expect(at(0.7)).toMatch(/^j_n,diff = −0,\d+ A\/cm²$/);
    expect(read({ hnu: 1, light: 0.3 }, "densities", 0.3)).toHaveLength(3);
  });

  test("without carriers there are none, and no distance to W_F", () => {
    for (const lens of ["bands", "densities"] as const)
      expect(read({ material: "SiO2", light: 0.5 }, lens, 0.5)).toEqual([
        "n = 0 cm⁻³",
        "p = 0 cm⁻³",
        "E = 0 V/cm",
      ]);
  });

  test("the densities fall straight down to the contacts, so the current is the same up to them", () => {
    const state = solved({ length: 30e-4, tau0: 1e-4, light: 0.5 });
    const j = (share: number) =>
      readAt(state, "densities", share * 30e-4).at(-1)![1];
    for (const share of [0, 0.001]) expectClose(j(share), j(0.01), 0.01);
    for (const share of [0.999, 1]) expectClose(j(share), j(0.99), 0.01);
  });

  test("pairs that are left after the light went out part the levels", () => {
    const shown = solved({ light: 0.5 });
    const state = changed(shown, { light: 0 }).at(shown.tau);
    expect(readAt(state, "bands", 0.015).at(-1)![0]).toBe("W_L − W_Fn");
  });
});

test("the measurement names the densities in equilibrium under light that works", () => {
  expect(rowsOf(solved({ light: 0.3 }))).toEqual(["n0", "p0", "ni"]);
  expect(rowsOf(solved({ light: 0.3, hnu: 1 }))).toEqual(["n", "p", "ni"]);
  expect(rowsOf(solved())).toEqual(["n", "p", "ni"]);
});
