import type { Page } from "@playwright/test";
import { expect, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

type Look = {
  /** 0 to 1, linear */
  colour: number[];
  dashes: string;
  width: string;
  name: string;
};

/** The lines in the legend of the chart, with their names */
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
    return [...document.querySelectorAll("li:has(svg) path")].map((line) => {
      const { stroke, strokeDasharray, strokeWidth } = getComputedStyle(line);
      context.fillStyle = stroke;
      context.fillRect(0, 0, 1, 1);
      return {
        colour: [...data()].slice(0, 3).map((part) => linear(part / 255)),
        dashes: strokeDasharray,
        width: strokeWidth,
        name: line.closest("li")?.textContent ?? "",
      };
    });
  });

const hasSameForm = (one: Look, other: Look) =>
  one.dashes === other.dashes && one.width === other.width;

test("the curves of a chart can be told apart without their colours", async ({
  app,
  page,
}) => {
  const brightness = ([r, g, b]: number[]) =>
    0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  const contrast = (one: Look, other: Look) => {
    const [dark, light] = [one, other]
      .map(({ colour }) => brightness(colour) + 0.05)
      .toSorted((a, b) => a - b);
    return light! / dark!;
  };
  await app.open("#sim=mosfet");
  await app.pick(/^Diagramm wählen: /, "Gate-Kapazität über UDS");
  const legend = await looksOf(page);
  expect(legend.length).toBe(3);
  const inChart = await page
    .locator("svg[role=img]")
    .last()
    .locator("text")
    .allTextContents();
  const alike = legend.flatMap((one, i) =>
    legend
      .slice(i + 1)
      .filter(
        (other) =>
          hasSameForm(one, other) &&
          contrast(one, other) < 1.2 &&
          // A name at its curve would tell it, too.
          ![one, other].every(({ name }) => inChart.includes(name)),
      )
      .map((other) => `${one.name} and ${other.name}`),
  );
  expect(alike).toEqual([]);
});
