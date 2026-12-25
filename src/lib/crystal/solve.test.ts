import { describe, expect, test } from "vitest";

import { DEFAULTS, type Constants } from "~/lib/constants";
import { INITIAL } from "~/lib/parameters";
import type { SettingsOf } from "~/lib/settings";
import { expectClose, reference } from "../../../test/reference";

import { solve } from "./solve";
import type { CrystalState } from "./state";

type Given = Partial<SettingsOf["crystal"]> & {
  constants?: Partial<Constants>;
};

const solved = ({ constants, ...given }: Given) =>
  solve({ ...INITIAL.crystal, ...given }, { ...DEFAULTS, ...constants });

interface Numbers {
  n: number;
  p: number;
  lnN: number | null;
  lnP: number | null;
  WF: number;
  ionized: number;
  L: number | null;
  excessMax?: number;
  excessMean?: number;
  case: string;
  hints: string[];
}

const numbersOf = ({ values, ...state }: CrystalState) => ({
  ...values,
  WF: values.WFV,
  ionized: state.ionised,
  L: state.L,
  excessMax: state.excessMax,
  excessMean: values.dnMean,
  case: state.case,
});

describe.each(["crystal-equilibrium", "crystal-field-light"])("%s", (file) => {
  test.each(reference<Given, Numbers>(file).cases)(
    "$name",
    ({ given, expected, tolerance }) => {
      const { lnN, lnP, hints, WF, ...numbers } = expected;
      const state = numbersOf(solved(given));
      expectClose(state, numbers, tolerance!);
      expectClose(state.WF, WF, tolerance!, 1e-6);
    },
  );
});
