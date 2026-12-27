import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

type Look = {
  /** 0 to 1, linear */
  colour: number[];
  dashes: string;
  width: string;
};

/** The curves of the chart in the measurement */
const looksOf = (page: Page) =>
  page.evaluate(() => {
    const { data, context } = (() => {
      const context = new OffscreenCanvas(1, 1).getContext("2d", {
        willReadFrequently: true,
      })!;
      return { context, data: () => context.getImageData(0, 0, 1, 1).data };
    })();
    const linear = (part: number) =>
      part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
    return [
      ...document.querySelectorAll("svg[role=img] g[clip-path] path[d^=M]"),
    ].map((line) => {
      const { stroke, strokeDasharray, strokeWidth } = getComputedStyle(line);
      context.fillStyle = stroke;
      context.fillRect(0, 0, 1, 1);
      return {
        colour: [...data()].slice(0, 3).map((part) => linear(part / 255)),
        dashes: strokeDasharray,
        width: strokeWidth,
      };
    });
  });

/** As someone sees it who has no cones for green (Machado, Oliveira, Fernandes 2009) */
const withoutGreen = ([r, g, b]: number[]) =>
  [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ].map(([x, y, z]) => Math.max(0, x! * r! + y! * g! + z! * b!));

/** How far apart two colours are to the eye, in OKLab: 1 is hardly to be seen side by side. */
function apart(one: number[], other: number[]) {
  const lab = ([r, g, b]: number[]) => {
    const [l, m, s] = [
      0.4122214708 * r! + 0.5363325363 * g! + 0.0514459929 * b!,
      0.2119034982 * r! + 0.6806995451 * g! + 0.1073969566 * b!,
      0.0883024619 * r! + 0.2817188376 * g! + 0.6299787005 * b!,
    ].map(Math.cbrt);
    return [
      0.2104542553 * l! + 0.793617785 * m! - 0.0040720468 * s!,
      1.9779984951 * l! - 2.428592205 * m! + 0.4505937099 * s!,
      0.0259040371 * l! + 0.7827717662 * m! - 0.808675766 * s!,
    ];
  };
  const [a, b] = [lab(one), lab(other)];
  return 100 * Math.hypot(...a.map((part, i) => part - b[i]!));
}

const hasSameForm = (one: Look, other: Look) =>
  one.dashes === other.dashes && one.width === other.width;

test("the curves of two shadows can be told apart by someone who does not tell red from green", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction&T=300");
  for (const kelvins of ["330", "360"]) {
    await app.press(app.button("Schatten"));
    await app.type("Temperatur", kelvins);
  }
  await expect
    .poll(async () => (await looksOf(page)).length)
    .toBeGreaterThan(2);
  const looks: Look[] = [];
  for (const one of await looksOf(page))
    if (
      !looks.some(
        (other) =>
          hasSameForm(one, other) &&
          apart(withoutGreen(one.colour), withoutGreen(other.colour)) < 5,
      )
    )
      looks.push(one);
  expect(looks.length, "curves that look different").toBe(3);
});
