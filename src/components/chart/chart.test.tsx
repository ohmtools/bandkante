import { render } from "@solidjs/testing-library";
import { createSignal, flush } from "solid-js";
import { expect, test } from "vitest";
import { page } from "vitest/browser";

import type { Chart } from "~/lib/chart";
import { chooseLanguage } from "~/state/language";

import { ChartPicture, type ShadowChart } from "./chart";

const CHART: Chart = {
  x: { title: "Spannung U_CE in V", from: 0, to: 4 },
  y: { title: "Strom", from: 0, to: 10 },
  curves: [
    { x: [0, 4], y: [1, 1], colour: "ring", dashed: true, name: "j_B" },
    { x: [0, 1, 2, 3, 4], y: [2, 4, NaN, 4, 2], colour: "foreground" },
  ],
  point: { x: 1, y: 4 },
  guides: [
    { axis: "x", at: 2, text: "f_T" },
    { axis: "x", at: 9, text: "f_β = 9" },
  ],
  values: "U_CE = 1 V",
  note: "bei 300 K",
};

function shown(chart: Partial<Chart> = {}, shadows?: ShadowChart[]) {
  chooseLanguage("de");
  const [width, setWidth] = createSignal(300);
  render(() => (
    <div style={{ width: `${width()}px` }}>
      <ChartPicture
        name="Kennlinie"
        chart={{ ...CHART, ...chart }}
        shadows={shadows}
      />
    </div>
  ));
  const picture = page.getByRole("img");
  const all = (selector: string) => [
    ...picture.element().querySelectorAll<SVGElement>(selector),
  ];
  const textsOf = () => all("text").map((text) => text.textContent);
  return { picture, all, textsOf, setWidth };
}

test("a chart has its name and what is read from it, its numbers, titles and curves", async () => {
  const { picture, all, textsOf } = shown();
  await expect.element(picture).toHaveAccessibleName("Kennlinie. UCE = 1 V");
  await expect.poll(textsOf).toContain("Spannung UCE in V");
  expect(textsOf()).toEqual(expect.arrayContaining(["0", "2", "4", "fT"]));
  const [other, own] = all("path").slice(-2);
  expect(other.getAttribute("stroke-dasharray")).toBe("4 3");
  // The line breaks where there is no value
  expect(own.getAttribute("d")!.match(/M/g)).toHaveLength(2);
  const title = all("tspan").find((part) => part.textContent === "CE")!;
  expect(title.getAttribute("font-size")).toBe("80%");
});

test("what does not lie in the picture stands below it: legend, guides beyond the axis, note", async () => {
  shown();
  await expect.element(page.getByRole("listitem")).toHaveTextContent("jB");
  for (const text of ["fβ = 9", "bei 300 K"])
    await expect.element(page.getByText(text)).toBeVisible();
});

test("without values it has its name alone, without curves its bars", async () => {
  const { picture, all } = shown({
    values: "",
    curves: [],
    point: null,
    guides: [],
    bars: [
      { name: "Si", value: 1, colour: "foreground", isCurrent: true },
      { name: "SiO₂", value: 9, colour: "ring", isCurrent: false },
    ],
  });
  await expect.element(picture).toHaveAccessibleName("Kennlinie");
  await expect.poll(() => all("rect[rx]").length).toBe(2);
  expect(all("rect[rx]").map((bar) => bar.getAttribute("fill"))).toEqual([
    "var(--accent-red)",
    "var(--ring)",
  ]);
});

test("the curve of the state lies over those that it is compared with", async () => {
  const [other, own] = CHART.curves;
  const { all } = shown({ curves: [own, other] });
  await expect.poll(() => all("path").length).toBe(2);
  expect(all("path").map((path) => path.getAttribute("stroke"))).toEqual([
    "var(--ring)",
    "var(--foreground)",
  ]);
});

test("a shadow lies behind the curves in its colour, with its own operating point", async () => {
  const { all } = shown({}, [
    { colour: "amber", chart: { ...CHART, point: { x: 3, y: 4 } } },
  ]);
  await expect.poll(() => all("circle").length).toBe(2);
  const [shadow, own] = all("circle");
  expect(shadow.getAttribute("fill")).toBe("var(--warning)");
  expect(Number(shadow.getAttribute("cx"))).toBeGreaterThan(
    Number(own.getAttribute("cx")),
  );
  // In its own dashes, but for a limit, or one could not tell which of the curves it belongs to
  const dashes = all("path").map((path) =>
    path.getAttribute("stroke-dasharray"),
  );
  expect(dashes).toEqual(["4 3", "18 3", "4 3", null]);
  const inks = all("path").map((path) =>
    path.closest("[stroke]")!.getAttribute("stroke")!,
  );
  const lines = all("path").map((path) => path.parentElement!);
  expect(lines[0].getAttribute("stroke")).toBe("var(--warning)");
  expect(inks.at(-1)).toBe("var(--foreground)");
});

test.fails(
  "a dashed curve far beyond the axes is not drawn in thousands of dashes: each frame makes them anew",
  async () => {
    const far = { x: [0, 1, 2, 3, 4], y: [-1e9, 1e9, 1e9, 1e9, 1e9] };
    const { all } = shown({}, [
      {
        colour: "amber",
        chart: { ...CHART, curves: [{ ...far, colour: "foreground" }] },
      },
    ]);
    const dashed = () =>
      all("path[stroke-dasharray]").map((path) =>
        (path as SVGPathElement).getTotalLength(),
      );
    await expect.poll(() => dashed().length).toBeGreaterThan(0);
    // Of twenty pictures
    expect(Math.max(...dashed())).toBeLessThan(6000);
  },
);

test("it takes the width of its place", async () => {
  const { all, setWidth } = shown();
  const right = () =>
    Math.max(...all("line").map((line) => Number(line.getAttribute("x2"))));
  await expect.poll(right).toBe(292);
  setWidth(500);
  flush();
  await expect.poll(right).toBe(492);
});

test("curves with names differ in their dashes, too, and the legend has the same", async () => {
  const curves = (["foreground", "kind-ue-border", "ring"] as const).map(
    (colour, i) => ({ x: [0, 4], y: [i + 1, i + 1], colour, name: `C_${i}` }),
  );
  const { all } = shown({ curves });
  await expect.poll(() => all("path").length).toBe(3);
  const looksOf = (paths: Element[]) =>
    paths
      .map(
        (path) =>
          `${path.getAttribute("stroke")} ${path.getAttribute("stroke-dasharray")}`,
      )
      .sort();
  const inLegend = page
    .getByRole("listitem")
    .elements()
    .map((item) => item.querySelector("path")!);
  expect(looksOf(all("path"))).toEqual([
    "var(--foreground) null",
    "var(--kind-ue-border) 8 3",
    "var(--ring) 2 3",
  ]);
  expect(looksOf(inLegend)).toEqual(looksOf(all("path")));
});
