import { describe, expect, it } from "vitest";

import { expectClose } from "../../../test/reference";
import { relativeCapacitance } from "./capacitance";
import { constantsWith, type Given, settingsWith, solved } from "./testing";
import { transistorOf } from "./transistor";

const TYPES = ["nfet", "pfet"] as const;

describe("current of the channel", () => {
  it("is level 1 of the notes in strong inversion", () => {
    const UDS = 3;
    const { K, a, lambdaM, Ich } = solved({ UGS: 2, UDS }).values;
    expectClose(Ich, (K / 2) * a! ** 2 * (1 + lambdaM * UDS), 0.01);
  });

  it("passes through U_DS = 0 without a kink", () => {
    const step = 1e-4;
    const slope = (UDS: number) => solved({ UDS }).values.Ich / UDS;
    expectClose(slope(-step), slope(step), 0.01);
  });

  it("has the slope g_m over U_GS", () => {
    const slope = (UDS: number, UGS: number) => solved({ UDS, UGS }).values.gm;
    for (const [UDS, UGS] of [
      [1, 0.1],
      [1, 0.35],
      [0.2, 1],
      [-0.4, 1],
      [-0.4, -0.3],
    ]) {
      const Ich = (step: number) => solved({ UDS, UGS: UGS + step }).values.Ich;
      expectClose(slope(UDS, UGS), (Ich(1e-5) - Ich(-1e-5)) / 2e-5, 1e-5);
    }
  });

  it("g_m is |I_ch|/(m·U_T) far below the threshold and √(2K·|I_ch|·(1 + λ·U_DS)) in saturation", () => {
    const below = solved({ UGS: -0.3 }).values;
    expectClose(below.gm, Math.abs(below.Ich) / (below.m * below.UT), 0.01);
    const { gm, K, Ich, lambdaM } = solved({ UGS: 1.5, UDS: 3 }).values;
    expectClose(gm, Math.sqrt(2 * K * Ich * (1 + lambdaM * 3)), 0.01);
  });
});

it.each(TYPES)("source and drain only swap their names in a %s", (type) => {
  for (const given of [
    { UGS: 1, UDS: 0.4, UBS: 0 },
    { UGS: 0.1, UDS: 0.5, UBS: -1, L: 1e-5 },
    { UGS: -2, UDS: 0.3, UBS: 0 },
  ]) {
    const { UGS, UDS, UBS } = given;
    const one = solved({ ...given, type });
    const other = solved({
      ...given,
      type,
      UGS: UGS - UDS,
      UDS: -UDS,
      UBS: UBS - UDS,
    });
    const shared = ({ values, capacitances }: typeof one) => ({
      Eox: values.Eox,
      jG: values.jG,
      CGB: capacitances.CGB,
    });
    expectClose(shared(other), shared(one), 1e-6);
    expectClose(other.values.Ich, -one.values.Ich, 1e-9);
    expectClose(other.capacitances.CGD, one.capacitances.CGS, 1e-9);
  }
});

describe("junctions to the substrate", () => {
  const IBS = (UBS: number) => solved({ UBS }).IBS;

  it("follow the diode equation in forward direction", () => {
    const { UT } = solved().values;
    expectClose(
      IBS(0.1) / IBS(0.05),
      Math.expm1(0.1 / UT) / Math.expm1(0.05 / UT),
      0.01,
    );
  });

  it("have no step at 0 V and are held back by the bulk's resistance", () => {
    expectClose(IBS(1e-6) / -IBS(-1e-6), 1, 1e-3);
    const { IBD } = solved({ UDS: -1 }).values;
    expect(IBD).toBeGreaterThan(1e-5);
    expect(IBD).toBeLessThan(1 / 1000);
  });
});

it("C_GB is that of C(V) as long as no electrons count", () => {
  const fet = transistorOf(settingsWith({}), constantsWith());
  for (let i = 0; i <= 30; i++) {
    const UGS = -3 + i / 10;
    const { capacitances, values } = solved({ UGS });
    const C = relativeCapacitance(fet, UGS);
    expectClose(capacitances.CGB / values.CoxTotal, C, 0.01);
  }
});

it("C_GB is nearly C_ox in accumulation, and falls steadily up to the threshold", () => {
  const share = (given: Given) => {
    const { capacitances, values } = solved({ UDS: 0, ...given });
    return capacitances.CGB / values.CoxTotal;
  };
  expect(share({ UGS: -3 })).toBeGreaterThan(0.95);
  let before = share({ UGS: -3 });
  for (let i = 1; i <= 335; i++) {
    const next = share({ UGS: -3 + i / 100 });
    expect(next).toBeLessThan(before);
    expect(next).toBeGreaterThan(before - 0.05);
    before = next;
  }
});
