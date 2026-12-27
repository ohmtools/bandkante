import { describe, expect, test } from "vitest";

import { recording } from "./testing";
import { widthOf, write, writeTitle } from "./text";
import { decades, ticks } from "./ticks";

describe("ticks", () => {
  test("stand at 1, 2 or 5 times a power of ten, at most four steps apart", () => {
    expect(ticks(-1, 1)).toEqual([-1, -0.5, 0, 0.5, 1]);
    expect(ticks(0, 70)).toEqual([0, 20, 40, 60]);
    expect(ticks(3e-20, 9e-20)).toEqual([4e-20, 6e-20, 8e-20]);
    expect(ticks(-1.1, 0.29)).toEqual([-1, -0.5, 0]);
  });

  test("0 is 0, never a remainder or −0", () => {
    for (const [from, to] of [
      [-0.3, 0.3],
      [-7e-7, 1e-7],
      [-0.01, 1.7],
    ])
      expect(
        ticks(from, to).filter((at) => Math.abs(at) < 1e-9 * (to - from)),
      ).toEqual([0]);
  });

  test("stay so many px apart as asked", () => {
    expect(ticks(0, 1, { length: 40, least: 14 })).toEqual([0, 0.5, 1]);
    expect(ticks(0, 1, { length: 10, least: 14 })).toHaveLength(2);
  });

  test("are never one number alone: it would give no scale", () => {
    expect(ticks(-4.8, 4.7)).toEqual([-4, -2, 0, 2, 4]);
    expect(ticks(0.6, 1.4, { length: 10 })).toEqual([0.6, 0.8, 1, 1.2, 1.4]);
    for (let i = 0; i < 2000; i++) {
      const [from, span] = [Math.sin(i) * 10, 10 ** (3 * Math.cos(i * i))];
      const { length } = ticks(from, from + span, { length: 1 + (i % 100) });
      expect(length, `${from}, ${span}`).toBeGreaterThan(1);
      expect(length).toBeLessThan(8);
    }
  });

  test("decades double their step where the lines would be too close", () => {
    expect(decades(-1, 1, 1)).toEqual([-1, 0, 1]);
    expect(decades(0, 8, 2)).toEqual([0, 2, 4, 6, 8]);
    expect(decades(-16, 0, 4)).toEqual([-16, -12, -8, -4, 0]);
    expect(decades(0, 20, 4, { length: 60, least: 14 })).toEqual([0, 8, 16]);
    // One number alone is no scale.
    expect(decades(0, 20, 6, { length: 18, least: 12 })).toEqual([0, 12]);
  });
});

describe("texts", () => {
  test("each one is measured once for a paper: to set a font may lay out the page", () => {
    const { paper } = recording(900, 290);
    const { context } = paper;
    let count = 0;
    const measureText = (text: string) => {
      count++;
      return context.measureText(text);
    };
    const counting = {
      ...paper,
      context: new Proxy(context, {
        get: (context, key) =>
          key === "measureText"
            ? measureText
            : (Reflect.get(context, key) as unknown),
      }),
    };
    const draw = () => {
      write(counting, "W_L", { style: "symbol", x: 10, y: 50, align: "right" });
      widthOf(counting, "W_L", "symbol");
      write(counting, "1,2", { style: "number", x: 10, y: 70 });
    };
    draw();
    expect(count).toBe(3);
    draw();
    expect(count).toBe(3);
  });

  test("an underscore lowers a smaller letter, symbols leave it 1 px", () => {
    const { paper, drawn } = recording(900, 290);
    write(paper, "W_Fn", { style: "symbol", x: 10, y: 50 });
    write(paper, "Kanalladung Q_K in As/cm²", { style: "title", x: 10, y: 80 });
    const [symbol, title] = drawn().texts;
    expect(symbol).toMatchObject({ text: "W_Fn", x0: 10, x1: 32, y: 50 });
    expect(title).toMatchObject({
      text: "Kanalladung Q_K in As/cm²",
      x0: 10,
      x1: 178,
    });
  });

  test("a halo lies below all letters, a plate below the halo", () => {
    const { paper, drawn } = recording(900, 290);
    write(paper, "0", {
      style: "number",
      x: 100,
      y: 50,
      align: "right",
      plate: true,
      halo: { ground: "card" },
    });
    expect(drawn().all).toMatchObject([
      { kind: "area", colour: "card 80 %", box: [91, 40, 102, 53] },
      { kind: "text", x0: 93, x1: 100, halo: "card 85 %", colour: "hour" },
    ]);
  });

  test("a title without room loses what follows its first comma", () => {
    const { paper, drawn } = recording(900, 290);
    const title = "Energie W in eV, 0 bei W_F links";
    const room = widthOf(paper, title, "title");
    writeTitle(paper, title, { x: 6, y: 14, room });
    writeTitle(paper, title, { x: 6, y: 14, room: room - 1 });
    expect(drawn().texts.map(({ text }) => text)).toEqual([
      title,
      "Energie W in eV",
    ]);
  });
});
