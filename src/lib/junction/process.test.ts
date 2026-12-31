import { describe, expect, test } from "vitest";

import type { SettingsOf } from "~/lib/settings";
import { expectClose, reference } from "../../../test/reference";

import type { JunctionState } from "./state";
import { changed, type Given, solved } from "./testing";

type Change = Partial<SettingsOf["junction"]>;

/** Minorities at shares of a neutral region, from the zone to the contact, cm⁻³ */
function minorities(
  { regions, profile }: JunctionState,
  side: "p" | "n",
  shares: readonly number[],
) {
  const [ofP, , ofN] = regions;
  const [from, to] = side === "p" ? [ofP.to, ofP.from] : [ofN.from, ofN.to];
  return shares.map((share) => {
    const { n, p } = profile([from + (to - from) * share]);
    return (side === "p" ? n : p)[0];
  });
}

const largest = (values: readonly (number | null)[]) =>
  Math.max(...values.map((value) => Math.abs(value ?? 0)));

const jOf = (state: JunctionState) => state.values.j!;
const UjOf = (state: JunctionState) => state.values.Uj!;

/** Carries 1 A/cm² at 20 mV in reverse */
const HOT_GE: Given = { material: "Ge", T: 390, NA: 8e15, ND: 5e14 };

/** A frame counts more than digits: as far off as nobody sees in the pictures. */
const SEEN = {
  storage: 0.1,
  recovery: 0.15,
  j: 0.09,
  Uj: 0.1,
  decades: 0.3,
};

describe("reference values", () => {
  interface Expected {
    tau: number;
    duration: number;
    ts?: number;
    trr?: number;
    j: (number | null)[];
    Uj: (number | null)[];
    T: number[];
    n: (number[] | null)[];
    p: (number[] | null)[];
  }
  const file = reference<
    { before: Given; changes: (Change & { at?: number })[] },
    Expected
  >("time-junction");
  const times = file.t as number[];
  const { shares } = file.places as { shares: number[] };

  test.each(file.cases)("$name", ({ given, expected }) => {
    let shown = solved(given.before);
    let process = changed(shown, {});
    let tau = shown.tau;
    for (const { at, ...change } of given.changes) {
      if (at !== undefined) shown = process.at(at * tau);
      const end = { ...shown.settings, ...change };
      tau = Math.max(shown.tau, solved(end as Given).tau);
      process = changed(shown, change);
    }
    expectClose(tau, expected.tau, 1e-4, 0, "tau");
    expectClose(process.duration, expected.duration, 0.02, 0, "duration");
    if (expected.ts === undefined) expect(process.storage).toBeUndefined();
    else expectClose(process.storage, expected.ts, SEEN.storage, 0, "ts");
    if (expected.trr !== undefined) {
      const { settings, constants } = process.at(Infinity);
      const least = Math.abs(settings.U / constants.RV) / 10;
      const { x, y } = process.current!;
      const k = Array.from(y).findIndex(
        (j, i) => x[i] > expected.ts! && Math.abs(j) < least,
      );
      expectClose(x[k], expected.trr, SEEN.recovery, 0, "trr");
      expectClose(process.recovery, expected.trr, SEEN.recovery, 0, "recovery");
    }

    const moments = times.map((t) => process.at(t * tau));
    const room = {
      j: SEEN.j * largest(expected.j),
      Uj: SEEN.Uj * largest(expected.Uj),
    };
    moments.forEach((state, i) => {
      const at = `at ${times[i]} τ`;
      expect(Math.abs(state.values.Tj! - expected.T[i]), at).toBeLessThan(0.01);
      const [j, Uj] = [expected.j[i], expected.Uj[i]];
      if (j === null || Uj === null) return;
      expectClose(jOf(state), j, 0, room.j, `j ${at}`);
      expectClose(UjOf(state), Uj, 0, room.Uj, `Uj ${at}`);
    });
    for (const [side, table] of [
      ["p", expected.n],
      ["n", expected.p],
    ] as const) {
      const least = shares.map(
        (_, k) => 2e-3 * largest(table.map((row) => row?.[k] ?? 0)),
      );
      moments.forEach((state, i) => {
        const row = table[i];
        if (row === null) return;
        const found = minorities(state, side, shares);
        row.forEach((density, k) => {
          if (density < least[k]) return;
          const decades = Math.abs(Math.log10(found[k] / density));
          const place = `minorities in ${side}, ${shares[k]}, ${times[i]} τ`;
          expect(decades, place).toBeLessThan(SEEN.decades);
        });
      });
    }
  });
});

const EVERY: { name: string; before: Given; change: Change }[] = [
  { name: "on", before: { U: 0 }, change: { U: 0.6 } },
  { name: "less forward", before: { U: 0.6 }, change: { U: 0.5 } },
  { name: "into reverse", before: { U: 0.6 }, change: { U: -5 } },
  { name: "into breakdown", before: { U: 0, ND: 1e17 }, change: { U: -14 } },
  { name: "light on", before: { U: -2 }, change: { light: 0.7 } },
  {
    name: "half the light",
    before: { U: 0, light: 1 },
    change: { light: 0.5 },
  },
  { name: "warmer", before: { U: 0.4 }, change: { T: 450 } },
  { name: "faster", before: { U: 0.6 }, change: { tau0: 1e-8 } },
  {
    name: "all at once",
    before: { U: -3, light: 0.3, T: 250, tau0: 1e-6 },
    change: { U: 0.7, light: 1, T: 350, tau0: 1e-5 },
  },
  {
    name: "all at once into reverse",
    before: { U: 0.7, light: 0.3, T: 350 },
    change: { U: -3, light: 1, T: 280 },
  },
  {
    name: "tunnel diode",
    before: { NA: 1e19, ND: 1e19, U: -0.1 },
    change: { U: 0.5 },
  },
];
const MOMENTS = [1e-4, 0.01, 0.03, 0.1, 0.5, 1, 3, 5, 5.5, 5.95];

const begun = ({ before, change }: { before: Given; change: Change }) => {
  const shown = solved(before);
  const process = changed(shown, change);
  const tau = (process.duration - (process.storage ?? 0)) / 6;
  return { shown, process, tau };
};

describe.each(EVERY)("$name", (one) => {
  const { shown, process, tau } = begun(one);
  const states = MOMENTS.map((t) => process.at(t * tau));

  test("begins with what is shown and ends in the steady state", () => {
    expect(process.at(0)).toBe(shown);
    const end = solved({ ...one.before, ...one.change });
    const last = process.at(process.duration);
    expect(last.values).toEqual(end.values);
    expect(last.settings).toEqual(end.settings);
    const nearly = process.at(process.duration * (1 - 1e-9));
    expectClose(nearly.values, end.values, 1e-5, 1e-9);
    const x = Float64Array.from({ length: 50 }, (_, i) => i * 6e-4);
    expectClose(nearly.profile(x).p, end.profile(x).p, 1e-5);
    expectClose(nearly.profile(x).n, end.profile(x).n, 1e-5);
  });

  test("the parts are the current, and the voltage is on its way", () => {
    const [from, to] = [shown.settings.U, process.at(Infinity).settings.U];
    for (const { values, jn, settings, isStoring } of states) {
      const { j, jpS, jRLZ, jT, jph, jBR } = values;
      const parts = [jn, jpS!, jRLZ!, jT!, jph!, jBR!];
      const sum = parts.reduce((sum, part) => sum + part, 0);
      expect(Math.abs(sum - j!)).toBeLessThanOrEqual(1e-9 * largest(parts));
      const { U } = settings;
      if (isStoring) expect(U).toBe(to);
      else expect((U - from) * (U - to)).toBeLessThanOrEqual(1e-12);
    }
  });

  test("bands are flat outside the zone, Fermi levels belong to the densities and nothing jumps", () => {
    for (const state of states) {
      const { regions, values, profile } = state;
      const [ofP, zone, ofN] = regions;
      const { WL } = profile([0, ofP.to * 0.7, ofP.to]);
      expect(Math.max(...WL) - Math.min(...WL)).toBeLessThan(1e-9);
      const right = profile([ofN.from, ofN.to]).WL;
      expect(Math.abs(right[0] - right[1])).toBeLessThan(1e-9);

      const inMiddle = profile([(zone.from + zone.to) / 2]);
      // Between the laws of p. 127 and 139 up to half of U_T more
      const apart = inMiddle.WFn[0] - inMiddle.WFp[0] - values.Uj!;
      expect(apart).toBeGreaterThan(-1e-3);
      expect(apart).toBeLessThan(values.UT! / 2);
      // In reverse the minorities rise from next to nothing right behind the edge.
      if (values.Uj! < 0.3) continue;
      for (const edge of [zone.from, zone.to]) {
        const near = 1e-9 * edge;
        const { WFn, WFp } = profile([edge - near, edge + near]);
        expect(Math.abs(WFn[0] - WFn[1])).toBeLessThan(1e-3);
        expect(Math.abs(WFp[0] - WFp[1])).toBeLessThan(1e-3);
      }
    }
  });

  // With a shorter lifetime on the way what begins then has a shorter main time.
  test.skipIf("tau0" in one.change)(
    "a change by 1 nV on the way changes next to nothing",
    () => {
      const to = process.at(Infinity).settings;
      const most = largest(Array.from(process.current!.y).concat(jOf(shown)));
      for (const at of [0.005, 0.05, 1, 3, 5]) {
        const again = changed(process.at(at * tau), {
          ...to,
          U: to.U + 1e-9,
        });
        for (const later of [1e-3, 0.01, 0.1, 1]) {
          if (at + later > 6) continue;
          const [j, expected] = [again, process].map((one, i) =>
            jOf(one.at((later + i * at) * tau)),
          );
          const what = `at ${at} τ, ${later} τ later`;
          expect(Math.abs(j - expected), what).toBeLessThan(0.02 * most);
        }
      }
    },
  );
});

describe("temperature on the way", () => {
  test.each([
    { before: { U: 0.4 }, change: { U: 0.6 } },
    { before: { U: 0.6 }, change: { U: -5 } },
    { before: { U: 0 }, change: { light: 0.5 } },
  ])("0.01 K along with $change", ({ before, change }) => {
    const { process, tau } = begun({ before, change });
    const warmer = begun({ before, change: { ...change, T: 300.01 } }).process;
    const most = largest(MOMENTS.map((t) => jOf(process.at(t * tau))));
    for (const t of MOMENTS) {
      const [j, other] = [process, warmer].map((one) => jOf(one.at(t * tau)));
      expect(Math.abs(j - other), `at ${t} τ`).toBeLessThan(1e-3 * most);
    }
  });
});

describe("the current goes on where it was", () => {
  test.each([
    { name: "from rest", before: { U: 0.6 }, first: {}, change: { U: 0.5 } },
    {
      name: "while it rises",
      before: { U: 0 },
      first: { U: 0.6 },
      change: { U: 0.3 },
    },
    {
      name: "in the storage",
      before: { U: 0.6 },
      first: { U: -5 },
      change: { U: 0.6 },
    },
    {
      name: "half the light",
      before: { U: 0, light: 1 },
      first: {},
      change: { light: 0.5 },
    },
  ])("$name", ({ before, first, change }) => {
    const middle = begun({ before, change: first });
    const shown = middle.process.at(0.01 * middle.tau);
    const next = changed(shown, change).at(1e-6 * middle.tau);
    expect(jOf(next) / jOf(shown)).toBeCloseTo(1, 1);
  });
});

describe("finite and not negative", () => {
  const places = Float64Array.from({ length: 60 }, (_, i) => i / 59);
  const every = (["Si", "Ge", "GaAs", "GaN"] as const).flatMap((material) =>
    [50, 100, 300, 600].flatMap((T) => [
      { before: { material, T, U: 0.7 }, change: { U: -5 } },
      { before: { material, T, U: -5 }, change: { U: 0.7, light: 1 } },
      {
        before: { material, T, U: 0, light: 1 },
        change: { T: T === 50 ? 600 : 50, light: 0 },
      },
    ]),
  );
  test.each(every)("$before → $change", ({ before, change }) => {
    const { process, tau } = begun({ before, change });
    for (const t of MOMENTS) {
      const { values, regions, profile } = process.at(t * tau);
      const { from, to } = { from: regions[0].from, to: regions[2].to };
      const shown = profile(places.map((share) => from + (to - from) * share));
      for (const [name, value] of Object.entries(values))
        expect(value, `${name} at ${t} τ`).toSatisfy(Number.isFinite);
      for (const [name, line] of Object.entries(shown))
        for (const value of line)
          expect(value, `${name} at ${t} τ`).toSatisfy(Number.isFinite);
      expect(Math.min(...shown.n, ...shown.p)).toBeGreaterThanOrEqual(0);
    }
  });
});

test("switched on the current rises without a fall and never passes its end", () => {
  const { process } = begun({ before: { U: 0 }, change: { U: 0.6 } });
  const j = Array.from(process.current!.y);
  // The voltage still rises when it arrives, and what it charges adds 0.3 % at most.
  const least = (i: number) => 0.997 * (j[i - 1] ?? 0);
  j.forEach((now, i) => expect(now).toBeGreaterThanOrEqual(least(i)));
  expect(Math.max(...j)).toBeLessThan(1.003 * j.at(-1)!);
  expect(j.at(-1)).toBe(jOf(process.at(Infinity)));
});

describe("a contact keeps the minorities it always has", () => {
  test.each<[string, Given, number]>([
    ["GaAs from 1.1 V", { material: "GaAs", U: 1.1 }, 1.2],
    ["GaAs from 1.2 V", { material: "GaAs", U: 1.2 }, 1.1],
    [
      "GaAs, short and well doped",
      { material: "GaAs", ND: 1e18, Wp: 0.01, Wn: 0.01, tau0: 1e-7, U: 1.1 },
      1.2,
    ],
  ])("%s", (_, before, U) => {
    const process = changed(solved(before), { U });
    const end = process.at(Infinity);
    for (const side of ["p", "n"] as const) {
      const [steady] = minorities(end, side, [1]);
      const factors = Array.from({ length: 99 }, (_, k) => {
        const state = process.at(((k + 1) / 100) * process.duration);
        return Math.log10(minorities(state, side, [1])[0] / steady);
      });
      expect(largest(factors), `decades off, ${side}`).toBeLessThan(1);
    }
  });
});

describe("switched into reverse", () => {
  const { process, tau } = begun({ before: { U: 0.6 }, change: { U: -5 } });
  const ts = process.storage!;

  test("the resistor holds the current until the charge is used up", () => {
    let last = Infinity;
    for (let k = 1; k <= 50; k++) {
      const state = process.at((k / 50) * ts);
      const [j, Uj] = [jOf(state), UjOf(state)];
      expect(state.isStoring).toBe(true);
      expect(j).toBeCloseTo((-5 - Uj) / 10, 5);
      expect(j).toBeGreaterThan(-0.5575);
      expect(j).toBeLessThan(-0.4999);
      expect(Uj).toBeLessThan(last);
      last = Uj;
    }
    expect(UjOf(process.at(ts))).toBeCloseTo(0, 3);
  });

  test("it recovers when a tenth of the current is left that the resistor held (p. 166)", () => {
    const { recovery } = process;
    expect(recovery).toBeGreaterThan(ts);
    const left = jOf(process.at(recovery!)) - jOf(process.at(Infinity));
    expect(left / jOf(process.at(ts))).toBeCloseTo(0.1, 2);
  });

  test("the zone opens gradually afterwards", () => {
    const w = Array.from(
      { length: 400 },
      (_, k) => process.at(ts + 0.002 * k * tau).values.w!,
    );
    const way = process.at(Infinity).values.w! - w[0];
    w.slice(1).forEach((now, k) => {
      expect(now).toBeGreaterThanOrEqual(w[k]);
      expect(now - w[k]).toBeLessThan(way / 3);
    });
  });

  test("it lasts six lifetimes from then on", () =>
    expect(process.duration).toBeCloseTo(ts + 6 * tau, 12));

  test("the storage time is that of the charge in a long region", () => {
    for (const [U, back] of [
      [0.6, -5],
      [0.55, -10],
      [0.65, -20],
    ]) {
      const before = { U, Wn: 0.2, Wp: 0.02 };
      const { process, shown, tau } = begun({ before, change: { U: back } });
      const forward = jOf(shown);
      const { storage } = process;
      const reverse = Math.abs(jOf(process.at(storage! / 2)));
      const share = forward / (forward + reverse);
      // The time after which erf √(t/τ) is the share, for small ones by a series
      const inTau = (Math.PI / 4) * (share + (Math.PI / 12) * share ** 3) ** 2;
      const what = `${U} V → ${back} V`;
      expectClose(storage! / tau, inTau, SEEN.storage, 0.005, what);
    }
  });

  test.each([
    [{ ND: 1e17, tau0: 1e-8, U: 1 }, -0.05],
    [{ ND: 1e17, tau0: 1e-6, U: 1.2 }, -0.05],
    [{ material: "Ge", ND: 1e17, tau0: 1e-6, U: 0.5 }, -0.1],
  ] satisfies [Given, number][])(
    "%o against only %d V: the junction opens when the charge is gone, not before, however long that takes",
    (before, U) => {
      const { process } = begun({ before, change: { U } });
      expect(process.storage).toBeGreaterThan(0);
      expect(UjOf(process.at(0.84 * process.duration))).toBeLessThan(0.02);
    },
  );

  test("a larger resistor takes longer", () => {
    const four = begun({ before: { U: 0.6, "c.RV": 40 }, change: { U: -5 } });
    expectClose(ts / tau, 0.048, SEEN.storage);
    expectClose(four.process.storage! / tau, 0.3, SEEN.storage);
  });

  test.each<[string, Given, Change, boolean]>([
    ["from forward", { U: 0.6 }, { U: -5 }, true],
    ["from none", { U: 0 }, { U: -5 }, false],
    ["from reverse", { U: -1 }, { U: -5 }, false],
    ["only down to 0 V", { U: 0.6 }, { U: 0 }, false],
    ["with a metal", { U: 0.3, metal: true }, { U: -5 }, false],
    // Light lifts U_j above 0 there, but nothing is stored that would flow off.
    ["in light", { U: -1e-3, light: 1 }, { light: 0.9 }, false],
    ["from 0 V in light", { U: 0, light: 1 }, { U: -0.1 }, false],
    ["from forward in light", { U: 0.4, light: 1 }, { U: -0.1 }, true],
    ["too little to see", { U: 0.4, tau0: 1e-8 }, { U: -16 }, false],
  ])("charge holds it up or not: %s", (_, before, change, isHeldUp) => {
    const { process } = begun({ before, change });
    expect(process.storage !== undefined).toBe(isHeldUp);
    expect(process.recovery !== undefined).toBe(isHeldUp);
    expect(process.at(1e-9).isStoring).toBe(isHeldUp);
  });

  test.each<[string, number, Change, boolean]>([
    ["again, while charge is stored", 0.02, { U: -6 }, true],
    ["warmer, while charge is stored", 0.02, { T: 320 }, true],
    ["back, while charge is stored", 0.02, { U: 0.4 }, false],
    ["further, once it is gone", 5, { U: -6 }, false],
  ])("on the way: %s", (_, at, change, isHeldUp) => {
    const next = changed(process.at(at * tau), { U: -5, ...change });
    expect(next.storage !== undefined).toBe(isHeldUp);
    expect(next.at(1e-9).isStoring).toBe(isHeldUp);
  });

  test.fails(
    "a change by 1 mV between t_s and t_rr changes next to nothing: the diode still recovers",
    () => {
      const at = ts + 0.1 * (process.recovery! - ts);
      const next = changed(process.at(at), { U: -4.999 });
      for (const later of [0.02, 0.05, 0.1, 0.2, 0.5]) {
        const [Uj, expected] = [next, process].map((one, i) =>
          UjOf(one.at(later * tau + i * at)),
        );
        expectClose(Uj, expected, SEEN.Uj, 0, `Uj ${later} τ later`);
      }
      expect(next.recovery).toBeGreaterThan(0);
    },
  );
});

test.each([-0.01, -0.1, -5])(
  "a photodiode switched from 0 V to %d V follows evenly",
  (U) => {
    const { process } = begun({ before: { U: 0, light: 1 }, change: { U } });
    const moments = Array.from({ length: 61 }, (_, k) =>
      UjOf(process.at((k / 60) * process.duration)),
    );
    const way = moments[0] - moments[60];
    moments.slice(1).forEach((now, k) => {
      expect(now).toBeLessThanOrEqual(moments[k] + 1e-6);
      expect(moments[k] - now).toBeLessThan(way / 5);
    });
  },
);

describe("it arrives by itself, not in the last moments", () => {
  test.each<[string, Given, Change]>([
    ["avalanche", { U: 0.6, ND: 1e17 }, { U: -16 }],
    ["Zener", { U: 0.6, ND: 5e17 }, { U: -5 }],
    ["a photocurrent", { U: 0.4, light: 1 }, { U: -0.1 }],
    ["a large current at a low voltage", { ...HOT_GE, U: 0.6 }, { U: -0.02 }],
  ])("%s", (_, before, change) => {
    const { process } = begun({ before, change });
    const end = process.at(Infinity);
    const late = process.at(0.84 * process.duration);
    expect(late).not.toBe(end);
    expectClose(UjOf(late) / UjOf(end), 1, 0.06);
    // A Zener current asks for the last hundredth of the voltage, too.
    expect(jOf(late) / jOf(end)).toBeGreaterThan(0.7);
    expect(jOf(late) / jOf(end)).toBeLessThan(1.1);
  });
});

describe("a change of next to nothing moves no density", () => {
  const SHARES = Array.from({ length: 41 }, (_, i) => i / 40);
  const every = (["Si", "Ge", "GaAs", "GaN"] as const).flatMap((material) =>
    [1e-8, 1e-7, 1e-6, 1e-5].flatMap((tau0) =>
      [0.3, 0.7].map((lamp) => ({ material, tau0, lamp })),
    ),
  );
  test.each(every)("$material, τ₀ = $tau0 s, lamp at $lamp", (given) => {
    const before = { ...given, U: 0.1, light: 1, hnu: 3.5 };
    const { process, shown } = begun({ before, change: { U: 0.1 + 1e-6 } });
    for (const part of [1e-6, 0.01, 0.3, 0.8, 0.999]) {
      const now = process.at(part * process.duration);
      for (const side of ["p", "n"] as const) {
        const was = minorities(shown, side, SHARES);
        minorities(now, side, SHARES).forEach((density, i) => {
          const decades = Math.log10((density + 1) / (was[i] + 1));
          expect(Math.abs(decades), `${side} at ${SHARES[i]}`).toBeLessThan(
            0.05,
          );
        });
      }
    }
  });

  test("where the light goes off or to another place", () => {
    const before = { tau0: 1e-7, light: 1, hnu: 3.5 };
    for (const change of [{ light: 0 }, { hnu: 0.4 }]) {
      const { process, shown } = begun({ before, change });
      const now = process.at(1e-9 * process.duration);
      for (const side of ["p", "n"] as const) {
        const was = minorities(shown, side, SHARES);
        minorities(now, side, SHARES).forEach((density, i) => {
          const decades = Math.log10((density + 1) / (was[i] + 1));
          expect(Math.abs(decades), `${side} at ${SHARES[i]}`).toBeLessThan(
            SEEN.decades,
          );
        });
      }
    }
  });
});

test("a junction that heated itself up is not in forward while it cools", () => {
  const before: Given = { material: "Ge", NA: 4e14, ND: 2e18, Wp: 8e-3 };
  const hot = { ...before, tau0: 2e-8, T: 439, U: -0.94 };
  const { process, shown } = begun({ before: hot, change: { U: 0 } });
  expect(shown.values.Tj).toBeGreaterThan(550);
  for (let k = 1; k <= 60; k++) {
    const state = process.at((k / 60) * process.duration);
    expect(UjOf(state)).toBeLessThan(0.01);
    expect(jOf(state)).toBeLessThanOrEqual(0.01);
  }
});

test("a junction that heated itself up cools within the voltages that are applied", () => {
  const before: Given = { material: "Ge", NA: 1e15, ND: 1.25e14, U: -12 };
  const hot = { ...before, Wn: 6.7e-5, light: 0.15, tau0: 4.5e-5 };
  const { process, shown, tau } = begun({
    before: hot,
    change: { T: 260, U: -7.6, light: 0, tau0: 5e-6 },
  });
  expect(shown.case).toBe("thermal");
  for (const t of [0.01, 0.05, 0.1, 0.2, 0.5, 1, 3])
    expect(UjOf(process.at(t * tau))).toBeGreaterThan(-12);
});
