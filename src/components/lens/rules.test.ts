import { describe, expect, it } from "vitest";

import { type Line, recording, type Text } from "~/components/canvas/testing";
import { DEFAULTS } from "~/lib/constants";
import type { State } from "~/lib/device";
import { type Lens, LENSES } from "~/lib/lenses";
import { placesOf } from "~/lib/places";
import type { Simulation } from "~/lib/settings";
import { atRest, changeOf } from "~/lib/time/change";

import { drawLens } from "./draw";
import { drawnLens, type Given, stateWith } from "./testing";
import { valuesAt } from "./read-off";

const wordsOf = ({ texts }: { texts: Text[] }) => texts.map(({ text }) => text);
const isNumber = ({ font }: Text) => font === "12 mono";

/** Pairs of texts that lie on each other */
const clashes = (texts: Text[]) =>
  texts.flatMap((a, i) =>
    texts
      .slice(i + 1)
      .filter((b) => a.x0 < b.x1 && b.x0 < a.x1 && Math.abs(a.y - b.y) < 9.5)
      .map((b) => `${a.text} (${a.y}) on ${b.text} (${b.y})`),
  );

function heightAt({ ways }: Line, x: number) {
  for (const way of ways)
    for (let i = 1; i < way.length; i++) {
      const [[x0, y0], [x1, y1]] = [way[i - 1], way[i]];
      if (x0 <= x && x <= x1 && x1 > x0)
        return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
    }
  return NaN;
}

/** [height at the left end, at the right end] */
const endsOf = (line: Line) => {
  const way = line.ways[0];
  return [way[0][1], way.at(-1)![1]];
};

const GIVEN: [Simulation, Given][] = [
  ["crystal", {}],
  ["crystal", { U: 5, light: 0.3 }],
  ["junction", {}],
  ["junction", { U: 0.6 }],
  ["junction", { U: -5 }],
  ["junction", { material: "GaN", U: -8 }],
  ["bipolar", {}],
  ["bipolar", { UBE: 0.65, UCE: 0.1 }],
  ["mosfet", {}],
  ["mosfet", { UGS: -2, UDS: 0 }],
];

const SIZES = [326, 530, 900].flatMap((width) =>
  [94, 110, 124, 172, 200, 290].map((height): [number, number] => [
    width,
    height,
  ]),
);
const HALO = "card 85 %";

describe("Along the channel", () => {
  const VOLTAGES: Given[] = [-2, 0, 1, 3].flatMap((UGS) =>
    [-0.3, 0, 0.1, 5].flatMap((UDS) =>
      [-2, 0].map((UBS) => ({ UGS, UDS, UBS })),
    ),
  );
  it.each<Given>(
    (["nfet", "pfet"] as const).flatMap((type) =>
      VOLTAGES.map((voltages) => ({ type, ...voltages })),
    ),
  )("no curve runs through the title of its row: %o", (given) => {
    for (const width of [326, 530, 900])
      for (const height of [172, 200, 290]) {
        const { texts, lines } = drawnLens("mosfet", "along", given, {
          size: [width, height],
        });
        const curves = lines.filter(({ ways }) => ways[0].length > 20);
        expect(curves).toHaveLength(3);
        for (const { text, x0, x1, y } of texts.filter(({ x0 }) => x0 === 6))
          for (let x = x0; x <= x1; x += 3)
            for (const curve of curves) {
              const at = heightAt(curve, x);
              const isThrough = at > y - 9 && at < y + 2;
              expect(isThrough, `${width} × ${height}: ${text}`).toBe(false);
            }
      }
  });

  it("a voltage of 0 is 0, not what rounding leaves of it", () => {
    const { texts } = drawnLens("mosfet", "along", {
      UDS: -0.0067,
      UBS: 0.5,
    });
    const [first] = texts.filter(isNumber);
    expect(first.text).toBe("0");
  });
});

/** Whether a curve of the state runs through the letters of a text */
const crossed = ({ lines, texts }: { lines: Line[]; texts: Text[] }) =>
  texts.filter(({ x0, x1, y }) =>
    lines
      .filter(({ width, ways }) => width === 2 && ways[0].length > 20)
      .some((curve) =>
        Array.from({ length: 5 }, (_, i) => x0 + (i / 4) * (x1 - x0)).some(
          (x) => {
            const at = heightAt(curve, x);
            return at > y - 8 && at < y;
          },
        ),
      ),
  );

describe("In every lens", () => {
  it.each<[Simulation, Lens, Given]>([
    ["junction", "bands", { metal: true }],
    ["junction", "densities", { metal: true }],
    ["bipolar", "densities", {}],
    ["bipolar", "densities", { type: "pnp", UBE: 0.6 }],
    [
      "crystal",
      "densities",
      { ND: 3.4e18, T: 507, U: -0.3, light: 0.38, hnu: 1.4, lamp: 0.97 },
    ],
  ])(
    "no curve runs through a name that has another place: %s, %s, %o",
    (simulation, lens, given) => {
      for (const size of [
        [358, 200],
        [900, 290],
      ] as const) {
        const drawn = drawnLens(simulation, lens, given, { size });
        const names = drawn.texts.filter(({ font }) => font === "13 symbol");
        expect(names.length).toBeGreaterThan(2);
        expect(
          wordsOf({ texts: crossed({ ...drawn, texts: names }) }),
          `${size}`,
        ).toEqual([]);
      }
    },
  );

  it.each(GIVEN)("no text lies on another: %s, %o", (simulation, given) => {
    for (const lens of LENSES[simulation] as readonly Lens[])
      for (const [width, height] of SIZES) {
        const { texts } = drawnLens(simulation, lens, given, {
          size: [width, height],
        });
        const where = `${lens}, ${width} × ${height}`;
        expect(clashes(texts), where).toEqual([]);
        const numbers = texts
          .filter((text) => isNumber(text) && text.x1 > width - 9)
          .map(({ y }) => y)
          .sort((a, b) => a - b);
        for (const [i, y] of numbers.entries())
          if (i) expect(y - numbers[i - 1], where).toBeGreaterThan(12);
      }
  });

  it.each(GIVEN)(
    "every text can be read where a line crosses it: %s, %o",
    (simulation, given) => {
      for (const lens of LENSES[simulation] as readonly Lens[])
        for (const size of SIZES) {
          const { areas, texts, lines } = drawnLens(simulation, lens, given, {
            size,
          });
          const plates = areas.filter(({ colour }) => colour === "card 80 %");
          const isOnPlate = ({ x0, x1, y }: Text) =>
            plates.some(
              ({ box: [left, top, right, bottom] }) =>
                left <= x0 && x1 <= right && top < y - 8 && y <= bottom,
            );
          for (const text of texts)
            expect(
              text.halo === HALO || isOnPlate(text),
              `${lens}, ${size}: ${text.text}`,
            ).toBe(true);
          // A number that a curve crosses stands below its line, if there is no curve.
          const grid = lines
            .filter(({ colour }) => colour === "grid")
            .flatMap(({ ways }) => ways.map(([[, y]]) => y));
          const curves = lines.filter(
            ({ colour, width, ways }) =>
              /foreground|kind-/.test(colour) &&
              width === 2 &&
              ways[0].length > 20,
          );
          const isCrossed = ({ x0, x1 }: Text, y: number) =>
            curves.some((curve) =>
              [x0, (x0 + x1) / 2, x1].some((x) => {
                const at = heightAt(curve, x);
                return at > y - 10 && at < y + 1;
              }),
            );
          const [first, second] = grid;
          const isRoomy = Math.abs(first - second) >= 28;
          for (const text of texts.filter(isNumber)) {
            const line = grid.find((y) => Math.abs(y - 3 - text.y) < 1);
            if (line === undefined || !isRoomy) continue;
            const isFree = line + 15 < size[1] * 0.6 - 8;
            if (isCrossed(text, text.y) && isFree)
              expect(isCrossed(text, line + 12), `${lens}: ${text.text}`).toBe(
                true,
              );
          }
        }
    },
  );

  it.each(GIVEN)(
    "the grid lies below all curves: %s, %o",
    (simulation, given) => {
      for (const lens of LENSES[simulation] as readonly Lens[]) {
        const { all } = drawnLens(simulation, lens, given);
        const lines = all.filter(({ kind }) => kind === "line") as Line[];
        const isGrid = ({ colour }: Line) => colour === "grid";
        const first = lines.findIndex(
          ({ colour, ways }) =>
            /foreground|kind-/.test(colour) && ways[0].length > 20,
        );
        if (first >= 0) expect(lines.findLastIndex(isGrid)).toBeLessThan(first);
      }
    },
  );
});

it.each([
  [326, 196],
  [390, 195],
] as const)(
  "The peak of the field at the emitter does not run through the title of its row, there is room below it: %d × %d",
  (...size) => {
    const { texts, lines } = drawnLens("bipolar", "field", {}, { size });
    const { x0, x1, y } = texts.find(({ text }) => /^Feldst/.test(text))!;
    const field = lines.find(
      ({ colour, width }) => colour === "kind-tu-border" && width === 2,
    )!;
    const isThrough = (base: number) =>
      field.ways[0].some(
        ([x, at]) => x0 < x && x < x1 && at > base - 9 && at < base + 2,
      );
    const height = (size[1] - 24 - 18) / 3;
    expect(isThrough(24 + 2 * height - 5), "below").toBe(false);
    expect(isThrough(y), "where it stands").toBe(false);
  },
);

describe("Field and charge", () => {
  it("names the largest charge, field and voltage", () => {
    const { areas, ...drawn } = drawnLens("junction", "field", {});
    expect(wordsOf(drawn)).toEqual(
      expect.arrayContaining(["+0,16", "−0,16", "+10", "−10", "+0,73"]),
    );
    const [box] = areas.filter(({ colour }) => colour.startsWith("kind-ue"));
    expect(box.box[2] - box.box[0]).toBeCloseTo(1.5);
    expect(box.box[2]).toBeCloseTo(0.42 * 900, 0);
  });

  it("makes room for a shadow", () => {
    const drawn = drawnLens(
      "junction",
      "field",
      {},
      {
        shadows: [{ NA: 1e19, U: -2 }],
      },
    );
    expect(wordsOf(drawn)).toContain("+1,6");
    const lines = drawn.lines.filter(({ colour }) => colour === "shadow");
    expect(lines.flatMap(({ ways }) => ways)).toHaveLength(4);
  });
});

it.each(["bands", "densities", "field"] as const)(
  "A shadow stands where its own picture has it, also of a metal behind a junction: %s",
  (lens) => {
    const ends = (given: Given, shadows: Given[], colour: string) =>
      drawnLens("junction", lens, given, { shadows })
        .lines.filter(
          (line) => line.colour === colour && line.ways[0].length > 20,
        )
        .map(({ ways }) => [ways[0].at(-1)![0], ways[0].length]);
    for (const metal of [true, false]) {
      const [own, other] = [{ metal }, { metal: !metal }];
      const shown = ends(own, [other], "shadow");
      expect(shown.length).toBeGreaterThan(0);
      expect(shown.map(([x]) => x)).toEqual(shown.map(() => 900));
      expect(shown).toEqual(ends(own, [other, other], "shadow 2"));
      expect(shown).toEqual(ends(other, [other], "shadow"));
    }
  },
);

describe("Along the channel", () => {
  const charge = ({ lines }: { lines: Line[] }) =>
    lines.find(
      ({ colour, width }) => colour.endsWith("e-border") && width === 2,
    )!;

  it("shows no charge and no voltage where there is none", () => {
    const off = drawnLens("mosfet", "along", { UGS: 0 });
    const row = 290 / 3;
    for (const y of endsOf(charge(off)))
      expect(2 * row - y).toBeLessThan(0.1 * row + 14);
    const flat = wordsOf(drawnLens("mosfet", "along", { UDS: 0 }));
    expect(flat).toContain("8,6·10⁻⁷");
    expect(flat.join()).not.toMatch(/0,65/);
    expect(wordsOf(drawnLens("mosfet", "along", {}))).toEqual(
      expect.arrayContaining(["1", "0", "8,6·10⁻⁷"]),
    );
    expect(wordsOf(drawnLens("mosfet", "along", { UDS: -0.5 }))).not.toContain(
      "10⁻¹⁶",
    );
  });

  it("is orange for the holes of a pFET", () => {
    const { lines, areas } = drawnLens("mosfet", "along", { type: "pfet" });
    const colours = [...lines, ...areas].map(({ colour }) => colour).join();
    expect(colours).toContain("kind-pr-border");
    expect(colours).not.toContain("kind-ue-border");
  });
});

describe("Across, below the gate", () => {
  it.each<Given>([{}, { UGS: 3 }, { UGS: -2 }, { type: "pfet" }, { NA: 1e18 }])(
    "no density runs through a title or a number: %o",
    (given) => {
      for (const width of [326, 530, 900])
        for (const height of [172, 200, 290, 400]) {
          const { texts, lines } = drawnLens("mosfet", "cross", given, {
            size: [width, height],
          });
          const densities = lines.filter(
            ({ ways, colour }) => ways[0].length > 20 && /kind-/.test(colour),
          );
          expect(densities).toHaveLength(2);
          const wanted =
            height < 290 ? /^(Dichten|Tiefe)/ : /^(Dichten|Tiefe|10¹)/;
          expect(
            texts.filter(({ text }) => /^10/.test(text)).length,
          ).toBeGreaterThan(1);
          for (const { text, x0, x1, y } of texts.filter(({ text }) =>
            wanted.test(text),
          ))
            for (let x = x0; x <= x1; x += 3)
              for (const line of densities) {
                const at = heightAt(line, x);
                const isThrough = at > y - 9 && at < y + 2;
                expect(isThrough, `${width} × ${height}: ${text}`).toBe(false);
              }
        }
    },
  );

  it("has one depth for the state and its shadows", () => {
    const [given, other] = [{ NA: 1e16 }, { NA: 1e17 }];
    const { lines } = drawnLens("mosfet", "cross", given, { shadows: [other] });
    /** Where the conduction band has come within 1 % of its height in the bulk, from the oxide on */
    const bend = (colour: string) => {
      const way = lines.find(
        (line) => line.colour === colour && line.ways[0].length > 20,
      )!.ways[0];
      expect(way.at(-1)![0]).toBeCloseTo(900);
      const [top, bottom] = [way[0][1], way.at(-1)![1]];
      const end = way.find(
        ([, y]) => Math.abs(y - bottom) < 0.01 * Math.abs(top - bottom),
      )!;
      return end[0] - 162;
    };
    const depth = (given: Given) => stateWith("mosfet", given).across.depth;
    expect(bend("shadow") / bend("foreground")).toBeCloseTo(
      depth(other) / depth(given),
      1,
    );
  });
});

it.each<Given>([{}, { type: "pfet" }, { UGS: 3 }, { UGS: -2 }])(
  "Across, below the gate, the energy axis has at least two numbers on a phone with the guide open: %o",
  (given) => {
    const size = [356, 82] as const;
    const { texts } = drawnLens("mosfet", "cross", given, { size });
    const numbers = texts.filter(
      (text) => isNumber(text) && /^[−\d]/.test(text.text),
    );
    expect(numbers.length).toBeGreaterThan(1);
  },
);

it("the row of the conduction band along the channel shows that of a pFET's shadow, too", () => {
  const drawn = drawnLens(
    "mosfet",
    "along",
    {},
    { shadows: [{ type: "pfet" }] },
  );
  const words = wordsOf(drawn);
  expect(words).toContain("Leitungsband W_L in eV, 0 bei Source");
  // Deep in its drain, the band gap above W_V, which lies there higher by 1 V
  const { WL } = stateWith("mosfet", { type: "pfet" }).bandsAlong([1.3]);
  expect(WL[0]).toBeCloseTo(2.12, 2);
  expect(words).toContain("2,1");
});

describe("Bands", () => {
  const cases: [Simulation, Given][] = [
    ...(["npn", "pnp"] as const).flatMap((type) =>
      [
        [0, 5],
        [0.65, 5],
        [0.65, 1],
        [0, 3],
      ].map(([UBE, UCE]): [Simulation, Given] => [
        "bipolar",
        { type, UBE, UCE },
      ]),
    ),
    ...[0, 0.5, -1, -5].map((U): [Simulation, Given] => ["junction", { U }]),
  ];
  it.each(cases)(
    "names and numbers can be read: %s, %o",
    (simulation, given) => {
      for (const height of [170, 290, 500]) {
        const { texts, lines } = drawnLens(simulation, "bands", given, {
          size: [900, height],
        });
        const levels = texts.filter(({ text }) => text.startsWith("W_F"));
        const numbers = texts.filter(isNumber);
        expect(levels.length * numbers.length).toBeGreaterThan(0);
        for (const { halo, text } of [...levels, ...numbers])
          expect(halo, text).toBe(HALO);
        if (levels.length === 2) expect(clashes(levels)).toEqual([]);
        if (height < 290) continue;
        const bands = lines.filter(
          ({ colour, width }) => colour === "foreground" && width === 2,
        );
        for (const { x0, x1, y, text } of levels)
          for (const band of bands)
            for (const x of [x0, (x0 + x1) / 2, x1]) {
              const at = heightAt(band, x);
              expect(
                at > y - 9 && at < y,
                `${text} at ${y}, a band at ${at}`,
              ).toBe(false);
            }
      }
    },
  );
});

it.each([
  [326, 94],
  [390, 130],
  [766, 124],
] as const)(
  "Each band has its own name beside it, however low the lens is: %d × %d",
  (...size) => {
    const { texts, lines } = drawnLens("junction", "bands", {}, { size });
    const [WL, WV] = lines.filter(
      ({ colour, width }) => colour === "foreground" && width === 2,
    );
    for (const [name, own, other] of [
      ["W_L", WL, WV],
      ["W_V", WV, WL],
    ] as const) {
      const { x0, x1, y } = texts.find(({ text }) => text === name)!;
      const away = (band: Line) =>
        Math.abs(heightAt(band, (x0 + x1) / 2) - (y - 4));
      expect(away(own), name).toBeLessThan(away(other));
    }
  },
);

it("In a low lens the index of a name is not cut off at the lower edge", () => {
  for (const [simulation, given] of GIVEN)
    for (const lens of LENSES[simulation] as readonly Lens[])
      for (let height = 70; height <= 130; height += 2) {
        const { texts } = drawnLens(simulation, lens, given, {
          size: [766, height],
        });
        // An index hangs 4 px below the base line.
        for (const { text, y } of texts.filter(({ font }) =>
          font.endsWith("symbol"),
        ))
          expect(y + 4, `${lens}, ${height}: ${text}`).toBeLessThanOrEqual(
            height,
          );
      }
});

it("In the bands a shadow of the other type has its real sign: the collector of a pnp lies higher", () => {
  const { lines } = drawnLens(
    "bipolar",
    "bands",
    {},
    { shadows: [{ type: "pnp" }] },
  );
  const step = (colour: string) => {
    const [left, right] = endsOf(
      lines.find((line) => line.colour === colour && line.ways[0].length > 20)!,
    );
    return Math.sign(right - left);
  };
  expect([step("foreground"), step("shadow")]).toEqual([1, -1]);
});

it.each([
  [326, 212],
  [390, 195],
  [900, 290],
] as const)(
  "In a lit crystal the line of the electrons does not run through its own name: %d × %d",
  (...size) => {
    const given = { light: 0.5 };
    const drawn = drawnLens("crystal", "densities", given, { size });
    const names = drawn.texts.filter(({ text }) => /^[np]$/.test(text));
    expect(names).toHaveLength(2);
    expect(wordsOf({ texts: crossed({ ...drawn, texts: names }) })).toEqual([]);
  },
);

describe("Densities", () => {
  const cases: [Simulation, Given][] = [
    ...[300, 500, 700].flatMap((T): [Simulation, Given][] => [
      ["crystal", { T, NA: 1e15, ND: 1e15 }],
      ["crystal", { T, NA: 0, ND: 1e15 }],
    ]),
    ["junction", {}],
    ["junction", { U: -8 }],
    ["junction", { U: 0.6 }],
    ["junction", { material: "GaN", U: -8 }],
    ["junction", { metal: true, U: 0.25 }],
    ["junction", { metal: true, U: -5 }],
    ["bipolar", {}],
    ["bipolar", { type: "pnp" }],
  ];
  it.each(cases)(
    "n and p stand at their own line: %s, %o",
    (simulation, given) => {
      for (const height of [130, 200, 290]) {
        const { state, texts, lines } = drawnLens(
          simulation,
          "densities",
          given,
          {
            size: [900, height],
          },
        );
        const names = texts.filter(({ text }) => text === "n" || text === "p");
        const lineOf = (name: string) =>
          lines.find(
            ({ colour, width }) =>
              width === 2 &&
              colour === (name === "n" ? "kind-ue-border" : "kind-pr-border"),
          );
        for (const { text, x0, y } of names) {
          const middle = y - 4;
          const away = (name: string) =>
            Math.abs(heightAt(lineOf(name)!, x0 + 3) - middle);
          expect(away(text), `${text} at ${height}`).toBeLessThanOrEqual(15);
          const other = away(text === "n" ? "p" : "n");
          if (!Number.isNaN(other) && other !== away(text))
            expect(away(text), `${text} at ${height}`).toBeLessThan(other);
          if ("metal" in state.settings && state.settings.metal)
            expect(x0).toBeGreaterThan(0.42 * 900);
        }
        expect(clashes(names)).toEqual([]);
      }
    },
  );

  it("have the whole diffusion length beside the lamp, with its name", () => {
    for (const lamp of [0, 0.3, 0.5, 0.62, 0.7, 0.9, 1]) {
      const given = { light: 0.5, lamp };
      const { lines, texts, state } = drawnLens("crystal", "densities", given);
      const [, [from, to]] = lines.find(
        ({ colour, ways }) =>
          colour === "muted-foreground" && ways.length === 3,
      )!.ways;
      const length = "L" in state ? state.L / state.settings.length : NaN;
      expect(to[0] - from[0]).toBeCloseTo(900 * Math.min(0.5, length));
      expect(from[0]).toBeGreaterThanOrEqual(0);
      expect(to[0]).toBeLessThanOrEqual(900);
      expect([from[0], to[0]].map(Math.round)).toContain(900 * lamp);
      expect(wordsOf({ texts })).toContain("L");
    }
  });

  it("of an intrinsic crystal have both names at the one line", () => {
    const given = { NA: 0, ND: 0 };
    for (const height of [130, 200, 290]) {
      const size = [900, height] as const;
      const { texts } = drawnLens("crystal", "densities", given, { size });
      expect(wordsOf({ texts })).toEqual(expect.arrayContaining(["n", "p"]));
    }
  });

  it("of an insulator are nothing", () => {
    const given = { material: "SiO2" } as const;
    const { lines, texts } = drawnLens("crystal", "densities", given);
    expect(lines.filter(({ colour }) => colour.startsWith("kind-"))).toEqual(
      [],
    );
    expect(texts.filter(({ text }) => /^10⁻/.test(text))).toEqual([]);
    const values = valuesAt(stateWith("crystal", given), "densities", 0.5);
    expect(values.slice(0, 2)).toEqual([
      ["n", 0],
      ["p", 0],
    ]);
  });

  it("of a metal are not told", () => {
    const state = stateWith("junction", { metal: true, U: -5 });
    expect(valuesAt(state, "densities", 0.2)).toEqual([["E", 0]]);
    const { lines } = drawnLens("junction", "densities", state.settings);
    const edge = 0.42 * 900;
    for (const { ways, colour, width } of lines)
      if (colour.startsWith("kind-") && width === 2)
        expect(ways[0][0][0]).toBeCloseTo(edge, 0);
    expect(
      new Map(valuesAt(state, "densities", 0.99)).get("n"),
    ).toBeGreaterThan(1e12);
  });
});

it("The occupancy has its whole name where that fits", () => {
  const at = (width: number) =>
    wordsOf(drawnLens("crystal", "bands", {}, { size: [width, 290] }));
  expect(at(900)).toEqual(expect.arrayContaining(["Besetzung f", "0", "1"]));
  expect(at(302)).toEqual(expect.arrayContaining(["f", "0", "1"]));
  expect(at(302)).not.toContain("Besetzung f");
});

it("In the neutral collector the field of a strong current is there, in the line as in what is read off", () => {
  const state = stateWith("bipolar", { UBE: 0.6, UCE: -1 });
  const E = new Map(valuesAt(state, "field", 0.95)).get("E")!;
  expect(Math.abs(E)).toBeGreaterThan(500);
});

it("W_V of a metal contact stands at its band, not above W_L", () => {
  const { texts, lines } = drawnLens(
    "junction",
    "bands",
    { metal: true, ND: 1e16, U: -1 },
    { size: [998, 625] },
  );
  const [WL] = lines.filter(
    ({ colour, width }) => colour === "foreground" && width === 2,
  );
  const name = texts.find(({ text }) => text === "W_V")!;
  expect(name.y).toBeGreaterThan(heightAt(WL, name.x1));
});

/** Places where the outline of an area crosses itself: there it has no width */
function pinches([way]: [number, number][][]) {
  const sides = way.slice(1).map((to, i) => [way[i], to] as const);
  const sideOf = (
    [a, b]: (typeof sides)[number],
    [x, y]: readonly [number, number],
  ) => Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
  const cross = (one: (typeof sides)[number], other: (typeof sides)[number]) =>
    sideOf(one, other[0]) * sideOf(one, other[1]) < 0 &&
    sideOf(other, one[0]) * sideOf(other, one[1]) < 0;
  return sides.flatMap((one, i) =>
    sides
      .slice(i + 2)
      .filter((other) => cross(one, other))
      .map(() => one[0].map(Math.round).join(", ")),
  );
}

describe("Currents", () => {
  it.each<[string, Given]>([
    ["at the start", {}],
    ["with a short lifetime in a long base", { WB: 20e-4, tau0: 1e-8 }],
    ["with a weakly doped emitter", { NE: 1e17 }],
  ])("no band shrinks to nothing on its way, %s", (_, given) => {
    const { areas } = drawnLens(
      "bipolar",
      "currents",
      { UBE: 0.65, UCE: 5, ...given },
      { size: [928, 292] },
    );
    const bands = areas.filter(({ colour }) => colour.startsWith("kind-"));
    expect(bands).toHaveLength(4);
    for (const { colour, ways } of bands)
      expect(pinches(ways), colour).toEqual([]);
  });
});

it.each([
  ["844 × 390", [390, 175]],
  ["360 × 740", [326, 138]],
  ["360 × 640", [326, 96]],
  ["375 × 667", [341, 87]],
] as const)(
  "Across, below the gate, the axis of the densities has at least two numbers on a phone of %s",
  (_, size) => {
    for (const given of [{}, { UGS: 3 }, { UGS: -2 }, { NA: 1e18 }]) {
      const { texts } = drawnLens("mosfet", "cross", given, { size });
      const title = texts.find(({ text }) => /^Dichten/.test(text))!;
      const numbers = texts.filter(
        (text) =>
          isNumber(text) && text.y > title.y - 14 && /^1/.test(text.text),
      );
      expect(numbers.length, JSON.stringify(given)).toBeGreaterThan(1);
    }
  },
);

const inTheMiddle = (line: Line) => heightAt(line, 450);
const bandAlong = ({ lines }: { lines: Line[] }, colour: string) =>
  lines.filter((line) => line.colour === colour).at(-1)!;

it("along the channel a reverse voltage at the bulk raises the barrier (p. 302)", () => {
  const drawn = drawnLens(
    "mosfet",
    "along",
    { UGS: 0, UDS: 0, UBS: -2 },
    { shadows: [{ UGS: 0, UDS: 0 }] },
  );
  const [own, shadow] = ["foreground", "shadow"].map((colour) =>
    bandAlong(drawn, colour),
  );
  expect(inTheMiddle(own)).toBeLessThan(inTheMiddle(shadow));
  for (const [i, end] of endsOf(own).entries())
    expect(end).toBeCloseTo(endsOf(shadow)[i]);
});

it("along the channel in cut-off W_L rises from the source to a barrier and falls to the drain (p. 299)", () => {
  const drawn = drawnLens("mosfet", "along", { UGS: 0, UDS: 1 });
  const band = bandAlong(drawn, "foreground");
  const [source, drain] = endsOf(band);
  expect(source - inTheMiddle(band)).toBeGreaterThan(3);
  expect(drain - source).toBeGreaterThan(3);
});

it.each(
  (["crystal", "junction", "bipolar", "mosfet"] as const).flatMap(
    (simulation) =>
      LENSES[simulation].map((lens) => [simulation, lens] as const),
  ),
)("a shadow has its dashes in every line: %s, %s", (simulation, lens) => {
  const { lines } = drawnLens(
    simulation,
    lens,
    {},
    {
      shadows: [{ T: 350 }],
      dash: [8, 3],
    },
  );
  const own = lines.filter(({ colour }) => colour === "shadow");
  expect(own.every(({ dash }) => dash === "8 3")).toBe(true);
  expect(lines.filter(({ dash }) => dash === "8 3")).toEqual(own);
});

describe("Stored charge", () => {
  const curvesOf = ({ lines }: { lines: Line[] }) =>
    lines.filter(({ ways, width }) => width === 2 && ways[0]?.length > 20);
  /** How far a line is from the straight one between its ends, as a share of its height */
  function bentBy({ ways: [way] }: Line) {
    const [[x0, y0], [x1, y1]] = [way[0], way.at(-1)!];
    const off = way.map(([x, y]) =>
      Math.abs(y - y0 - ((x - x0) / (x1 - x0)) * (y1 - y0)),
    );
    return Math.max(...off) / Math.abs(y1 - y0);
  }

  it("falls linearly through a short base, and not through one of many diffusion lengths (p. 206)", () => {
    const inBase = (WB: number) =>
      curvesOf(
        drawnLens("bipolar", "minorities", { UBE: 0.65, UCE: 5, WB }),
      )[1];
    expect(bentBy(inBase(2e-4))).toBeLessThan(0.02);
    expect(bentBy(inBase(5e-2))).toBeGreaterThan(0.3);
  });

  it("has one axis and the line of its beginning during a process (p. 166)", () => {
    const from = stateWith("junction", { U: 0.6 });
    const to = stateWith("junction", { U: -5 });
    const { change } = changeOf(atRest(from), 0, to.settings, DEFAULTS);
    const drawnAt = (state: State) => {
      const { paper, drawn } = recording(900, 290);
      drawLens(paper, "minorities", {
        state,
        shadows: [],
        head: null,
        language: "de",
      });
      return drawn();
    };
    const numbersOf = (drawn: { texts: Text[] }) =>
      drawn.texts.filter(isNumber).map(({ text, y }) => ({ text, y }));
    const early = drawnAt(change.at(0.5 * change.storage!));
    const late = drawnAt(change.at(change.recovery!));
    expect(numbersOf(late)).toEqual(numbersOf(early));
    expect(wordsOf(early)).toContain("t = 0");
    expect(wordsOf(drawnAt(to))).not.toContain("t = 0");
  });

  describe("the line of its beginning in the base", () => {
    /** Where the lines of the beginning are and where the base is, px, soon after a change */
    function beginningOf(from: Given, to: Given) {
      const { settings } = stateWith("bipolar", { ...from, ...to });
      const before = atRest(stateWith("bipolar", from));
      const { change } = changeOf(before, 0, settings, DEFAULTS);
      const state = change.at(0.1 * change.duration);
      const { paper, drawn } = recording(900, 290);
      drawLens(paper, "minorities", {
        state,
        shadows: [],
        head: null,
        language: "de",
      });
      const { u0, u1 } = placesOf(state).regions[2];
      const lines = drawn()
        .lines.filter(({ dash }) => dash === "2 3")
        .map(({ ways: [way] }) => [way[0][0], way.at(-1)![0]]);
      return { lines, base: [900 * u0, 900 * u1] };
    }
    const GIVEN = { UBE: 0.65, UCE: 5 };

    it("spans it when a voltage changes", () => {
      const { lines, base } = beginningOf({ ...GIVEN, WB: 2e-3 }, { UBE: 0.6 });
      const [, [left, right]] = lines;
      expect(Math.abs(left - base[0])).toBeLessThan(10);
      expect(Math.abs(right - base[1])).toBeLessThan(10);
    });

    it.fails("does not leave it when it becomes shorter", () => {
      const { lines, base } = beginningOf({ ...GIVEN, WB: 2e-3 }, { WB: 5e-5 });
      for (const [left, right] of lines)
        if (left < base[1] - 1) expect(right).toBeLessThanOrEqual(base[1] + 1);
    });
  });
});
