import { describe, expect, it } from "vitest";

import { CONSTANTS, DEFAULTS } from "~/lib/constants";
import type { Device } from "~/lib/device";
import { DEVICES } from "~/lib/devices";
import { GUIDE } from "~/lib/guide";
import type { Both } from "~/lib/language";
import { allowed } from "~/lib/limits";
import {
  entryOf,
  INITIAL,
  parametersOf,
  type Settings,
  SIMULATIONS,
} from "~/lib/parameters";
import { chance } from "~/lib/particles/random";
import { PRESETS } from "~/lib/presets";
import { QUANTITIES } from "~/lib/quantities";
import { scaleOf } from "~/lib/scales";
import type { Simulation } from "~/lib/settings";

import { de } from "./de";
import { EFFECTS, textOf } from "./effects";
import { en } from "./en";
import { writtenReference } from "./references";

/** Every text that lies beside its data */
function* bothIn(data: unknown): Generator<Both> {
  if (typeof data !== "object" || data === null) return;
  if ("de" in data && "en" in data) yield data as Both;
  else for (const one of Object.values(data)) yield* bothIn(one);
}

describe("the texts", () => {
  const places = (text: string) => text.match(/\{\{ \w+ \}\}/g)?.toSorted();

  it("stand in both languages, with the same places", () => {
    expect(Object.keys(en)).toEqual(Object.keys(de));
    for (const [key, text] of Object.entries(de)) {
      const other = en[key as keyof typeof de];
      expect(text && other, key).toBeTruthy();
      expect(places(other), key).toEqual(places(text));
    }
    for (const text of bothIn(EFFECTS)) expect(text.de && text.en).toBeTruthy();
  });

  it("call N_L and N_V the equivalent densities of states, as p. 41 of the notes does", () => {
    const names = [
      ...[QUANTITIES.NLT, QUANTITIES.NVT],
      ...[CONSTANTS.NL_Si, CONSTANTS.NV_Si],
    ].map(({ de }) => de);
    for (const name of names) expect(name).toMatch(/^Äquivalente Zustands/);
  });

  it("call h and ε₀ as the notes do (p. 7, 8, 81)", () => {
    expect(CONSTANTS.h.de).toMatch(/Wirkungsquantum/);
    expect(CONSTANTS.eps0.de).toMatch(/Permittivität|Dielektrizitätskonstante/);
  });

  it("write the excess by light with a dash, as p. 83 and the cards do", () => {
    expect(QUANTITIES.dnMean.tex).not.toMatch(/Delta/);
    expect(QUANTITIES.dnMean.tex).toMatch(/[np]'/);
  });

  it("tell on which scale the base profile is a straight line: the lens beside it has powers of ten (p. 187)", () => {
    for (const texts of [de, en])
      expect(texts["axis.densities"]).toMatch(/\(log\)$/);
  });

  it("call γ and φ_b of the threshold voltage as p. 321 of the notes does", () => {
    const { gammaBody, phib300 } = QUANTITIES;
    expect(gammaBody.de).toMatch(/^Volumenparameter/);
    expect(phib300.de).toMatch(/^Volumenpotential/);
  });

  it("do not say that the notes know the substrate diode only blocking (p. 313, 320)", () => {
    expect(de["limitReasons.substrate"]).not.toMatch(/kennt sie nur gesperrt/);
    expect(en["limitReasons.substrate"]).not.toMatch(/only treat it reverse/);
  });

  it.each([
    [/Bahnwiderst/, /(\w+) resistances?\b/i],
    [/Verarmungstyp/, /depletion[ -](\w+)/i],
  ])("have one English name for what has one in German: %s", (german, name) => {
    const texts = [
      ...bothIn([EFFECTS, PRESETS, CONSTANTS]),
      ...Object.keys(de).map((key) => ({
        de: de[key as keyof typeof de],
        en: en[key as keyof typeof de],
      })),
    ].filter((text) => german.test(text.de));
    expect(texts.length).toBeGreaterThan(1);
    const names = texts.map((text) => name.exec(text.en)?.[1].toLowerCase());
    expect([...new Set(names)]).toHaveLength(1);
  });

  it("are all shown somewhere", () => {
    const sources = import.meta.glob<string>(
      ["/src/**/*.{ts,tsx}", "!/src/lib/texts/{de,en}.ts", "!/src/**/*.test.*"],
      { query: "?raw", import: "default", eager: true },
    );
    const code = Object.values(sources).join("\n");
    const isNamed = (key: string) =>
      code.includes(`"${key}"`) ||
      code.includes(`\`${key.replace(/\..*/, "")}.\${`);
    expect(Object.keys(de).filter((key) => !isNamed(key))).toEqual([]);
  });
});

describe("the effects", () => {
  it.each(SIMULATIONS)("are all that a device can show: %s", (simulation) => {
    const device = DEVICES[simulation] as Device<Simulation>;
    const names = parametersOf(simulation);
    for (let turn = 0; turn < 400; turn++) {
      // From all over the sliders
      const wished = names.reduce<Settings>((settings, name, i) => {
        const share = chance(1, turn, i);
        const { choices } = entryOf(simulation, name);
        const value =
          choices instanceof Array
            ? choices[Math.floor(share * choices.length)]
            : choices
              ? share < 0.5
              : scaleOf(simulation, name, settings, DEFAULTS).valueAt(share);
        return { ...settings, [name]: value };
      }, INITIAL[simulation]);
      const settings = allowed(simulation, wished, DEFAULTS);
      const state = device.solve(settings, DEFAULTS);
      for (const key of [state.case, ...device.hints(state)])
        expect(EFFECTS[simulation], key).toHaveProperty(key);
    }
  });

  it("speak of holes where they are in the place of the electrons", () => {
    const { freezeout } = EFFECTS.crystal;
    const crystal = INITIAL.crystal;
    expect(textOf(freezeout, crystal)).toBe(freezeout.text);
    expect(textOf(freezeout, { ...crystal, NA: 1e17 })).toBe(
      freezeout.mirrored,
    );
    const { cutoff } = EFFECTS.mosfet;
    expect(textOf(cutoff, { ...INITIAL.mosfet, type: "pfet" })).toBe(
      cutoff.mirrored,
    );
    // The junction has both kinds, whatever its doping.
    const { ideal } = EFFECTS.junction;
    expect(textOf(ideal, INITIAL.junction)).toBe(ideal.text);
  });

  it("name no single material where the generation current of all dominates", () => {
    const { solve, hints } = DEVICES.junction;
    for (const material of ["Si", "Ge", "GaAs", "GaN"] as const) {
      const doping = { NA: 1e17, ND: 1e17 };
      const settings = { ...INITIAL.junction, ...doping, material, U: -1 };
      expect(hints(solve(settings, DEFAULTS)), material).toContain(
        "reverseGen",
      );
    }
    for (const text of Object.values(EFFECTS.junction.reverseGen.text))
      expect(text).not.toMatch(/\b(Si|Ge|GaAs|GaN)\b/);
  });

  const shownAt = <S extends Simulation>(simulation: S, given: object) => {
    const { solve, hints } = DEVICES[simulation] as Device<S>;
    const state = solve({ ...INITIAL[simulation], ...given }, DEFAULTS);
    const values = state.values as Record<string, number>;
    return { state, values, hints: hints(state) as readonly string[] };
  };

  it("let the zone of a diode grow only up to a contact", () => {
    const thin = { ND: 1e14, Wn: 3e-4, tau0: 1e-9 };
    const [less, more] = [-5, -10].map((U) =>
      shownAt("junction", { ...thin, U }),
    );
    for (const name of ["Cs", "jRLZ"])
      expect(more.values[name] / less.values[name]).toBeCloseTo(1, 1);
    for (const hint of ["reverseGen", "capReverse"] as const) {
      expect(more.hints).toContain(hint);
      const { de, en } = EFFECTS.junction[hint].text;
      expect(de).toContain("bis die RLZ einen Kontakt erreicht");
      expect(en).toMatch(/until the (depletion )?zone reaches a contact/);
    }
  });

  it("call no channel uniform that thins out towards the drain (p. 267)", () => {
    const { solve } = DEVICES.mosfet;
    const state = solve({ ...INITIAL.mosfet, UDS: 0.55 }, DEFAULTS);
    const [atSource, atDrain] = state.along([0, 1]).QK;
    expect(atDrain).toBeLessThan(atSource / 5);
    const { text } = EFFECTS.mosfet[state.case as "triode"];
    expect(text.de).not.toContain("gleichmäßiger Kanal");
    expect(text.en).not.toContain("uniform channel");
  });

  it("promise of a transistor only what its hint asks for", () => {
    const { bipolar } = EFFECTS;
    // A short base, but an emitter that injects badly
    const weak = shownAt("bipolar", { NE: 1e17, NB: 1e17 });
    expect(weak.hints).toContain("shortBase");
    expect(weak.values.B).toBeLessThan(5);
    for (const text of [bipolar.shortBase.text, bipolar.shortBase.mirrored!]) {
      expect(text.de).not.toContain("B ist groß");
      expect(text.en).not.toContain("B is large");
    }
    const long = shownAt("bipolar", { tau0: 1e-7, WB: 15e-4 });
    expect(long.hints).toContain("longBase");
    expect(1 / Math.cosh(long.values.wB / long.values.Ln)).toBeGreaterThan(0.6);
    for (const text of [bipolar.longBase.text, bipolar.longBase.mirrored!]) {
      expect(text.de).not.toContain("die meisten");
      expect(text.en).not.toContain("most");
    }
    const low = shownAt("bipolar", { UBE: 0.55 });
    expect(low.hints).toContain("lowCurrent");
    expect(low.values.B).toBeGreaterThan(80);
    expect(bipolar.lowCurrent.text.de).toContain("sinkt B");
    expect(bipolar.lowCurrent.text.en).toContain("B falls");
    const thick = shownAt("bipolar", { NB: 1e17, NC: 1e17, WB: 5e-4 });
    expect(thick.hints).toContain("earlyStrong");
    expect(thick.values.Uea).toBeGreaterThan(200);
    expect(bipolar.earlyStrong.text.de).not.toMatch(/ist stark|klein/);
    expect(bipolar.earlyStrong.text.en).not.toMatch(/is strong|small/);
  });

  it("call a collector lightly doped and its gain small only where it is so", () => {
    const { values, state } = shownAt("bipolar", {
      NC: 1e18,
      UBE: 0,
      UCE: -0.7,
    });
    expect(state.case).toBe("inverse");
    expect(-values.jE / values.jB).toBeGreaterThan(100);
    const { de, en } = EFFECTS.bipolar.inverse.text;
    expect(de).toMatch(/Beim typischen Profil .*B klein/);
    expect(en).toMatch(/With the typical profile .*B is small/);
  });

  it("call the temperature behaviour of a MOSFET opposite only where its current falls with T", () => {
    const { set } = GUIDE.mosfet.find(({ key }) => key === "vsBipolar")!;
    const at = (T: number) => shownAt("mosfet", { ...set, T }).values.ID;
    const { de, en } = EFFECTS.mosfet.vsBipolar.text;
    // At a fixed U_BE the current of a bipolar transistor rises with T, as here.
    expect(at(310)).toBeGreaterThan(at(290));
    expect(de).toMatch(/Bei großem U_GS ist der Temperaturgang/);
    expect(en).toMatch(/At high U_GS the temperature dependence/);
    const high = (T: number) =>
      shownAt("mosfet", { ...set, UGS: 2, UDS: 3, T }).values.ID;
    expect(high(310)).toBeLessThan(high(290));
  });

  it("say what the substrate does with either sign", () => {
    const [negative, without, positive] = [-1, 0, 0.3].map((UBS) =>
      shownAt("mosfet", { UBS }),
    );
    for (const { hints } of [negative, positive])
      expect(hints).toContain("bodyEffect");
    expect(negative.values.Uth).toBeGreaterThan(without.values.Uth);
    expect(positive.values.Uth).toBeLessThan(without.values.Uth);
    const { text, mirrored } = EFFECTS.mosfet.bodyEffect;
    expect(text.de).toMatch(/Negatives.*U_th steigt.*Positives senkt U_th/);
    expect(text.en).toMatch(/negative.*U_th rises.*positive.*lowers U_th/);
    expect(mirrored!.de).toMatch(/Positives.*U_th sinkt.*Negatives hebt U_th/);
    expect(mirrored!.en).toMatch(/positive.*U_th falls.*negative.*raises U_th/);
  });

  it("name the slope below the threshold with the settings it holds for", () => {
    const slopeAt = (given: object) => {
      const { state } = shownAt("mosfet", { UGS: 0, ...given });
      return 1000 * (state as { swing: number }).swing;
    };
    for (const NA of [1e16, 1e17, 1e18])
      expect(Math.abs(slopeAt({ NA, dox: 1e-7 }) - 80)).toBeLessThan(8);
    expect(slopeAt({ T: 400, dox: 1e-7 })).toBeGreaterThan(95);
    expect(slopeAt({ NA: 1e18, dox: 2e-6 })).toBeGreaterThan(95);
    const { text, mirrored } = EFFECTS.mosfet.cutoff;
    for (const { de, en } of [text, mirrored!]) {
      expect(de).toContain("bei 300 K und dünnem Oxid etwa eine Dekade je 80");
      expect(en).toMatch(/at 300 K with a thin oxide about one decade per 80/);
    }
  });

  it("have a reference if they have a number", () => {
    for (const simulation of SIMULATIONS)
      for (const [key, effect] of Object.entries(EFFECTS[simulation]))
        for (const language of ["de", "en"] as const)
          expect(
            writtenReference(effect, language) !== undefined,
            `${simulation} ${key}`,
          ).toBe(effect.id !== undefined);
  });

  it.each([
    [{ pages: "p. 43" }, "S. 43", "p. 43"],
    [
      { pages: "p. 127, 140", how: "derived" },
      "abgeleitet aus S. 127, 140",
      "derived from p. 127, 140",
    ],
    [{ how: "beyond" }, "über das Skript hinaus", "beyond the lecture notes"],
    [
      { pages: "supplement MOS p. 71, p. 297–298" },
      "Zusatz MOS S. 71, S. 297–298",
      "Supplement MOS p. 71, p. 297–298",
    ],
    [
      { pages: "p. 50, supplement p. 7" },
      "S. 50, Zusatz Bandlücke S. 7",
      "p. 50, Supplement band gap p. 7",
    ],
    [
      { pages: "p. 260, supplement CMOS p. 6" },
      "S. 260, Zusatz CMOS S. 6",
      "p. 260, Supplement CMOS p. 6",
    ],
  ] as const)("name their pages: %o", (reference, german, english) => {
    expect(writtenReference(reference, "de")).toBe(german);
    expect(writtenReference(reference, "en")).toBe(english);
  });

  it("let the saturation current, not every reverse current, double about every 7 K (p. 133)", () => {
    const { de, en } = EFFECTS.junction.temperature.text;
    expect(de).toMatch(/Sperrsättigungsstrom/);
    expect(en).toMatch(/saturation current/);
  });

  it("name the pages that show the straight profile (p. 189) and the junction in reverse (p. 131)", () => {
    expect(EFFECTS.crystal.shortSample.pages).toMatch(/189/);
    expect(EFFECTS.junction.reverse.pages).toMatch(/131/);
  });

  it("name the page of the transit time (p. 230)", () => {
    const { pages, text } = EFFECTS.bipolar.fastSlow;
    expect(text.de).toContain("Transitzeit");
    expect(pages).toMatch(/\b230\b/);
  });
});
