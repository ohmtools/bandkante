import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { computeCells } from "~/lib/map/cells";
import { now } from "~/state/testing";

import * as draw from "./draw";
import MapPanel from "./map-panel";

vi.mock("./draw", { spy: true });
vi.mock("~/lib/map/cells", { spy: true });
beforeEach(() => page.viewport(360, 900));

const shown = (hash: string) => {
  vi.mocked(draw.drawCells).mockClear();
  return renderInApp(hash, () => <MapPanel />);
};
const map = () => page.getByRole("img", { name: /^Landkarte über / });
const point = () => page.getByRole("slider");
const drawnCells = () => vi.mocked(draw.drawCells).mock.lastCall?.[1].cells;
/** Until nothing is drawn any more, also when the fonts have come */
async function mapIsThere() {
  await expect.poll(drawnCells).toHaveLength(51 * 33);
  await document.fonts.ready;
}

test("the map says what it is about and where the device stands", async () => {
  shown("#sim=junction");
  await expect
    .element(map())
    .toHaveAccessibleName(
      "Landkarte über Spannung U in V und Donatoren ND in cm⁻³. Aktueller Zustand: Gleichgewicht.",
    );
  await expect
    .element(point())
    .toHaveAttribute(
      "aria-valuetext",
      "Spannung U 0 V, Donatoren ND 4,5·10¹⁴ cm⁻³",
    );
  await mapIsThere();
  const names = vi.mocked(draw.drawNames).mock.lastCall![1];
  expect(names.map(({ text }) => text)).toContain("Sperrbetrieb");
});

test("keys and pointer move the point and the device; the cells stay", async () => {
  const app = shown("#sim=junction");
  await mapIsThere();
  const cells = drawnCells();
  point().element().focus();
  await userEvent.keyboard("{ArrowRight}{ArrowUp}{Alt>}{ArrowRight}{/Alt}");
  expect(app.settings()).toMatchObject({ U: 0.04, NA: 1e18 });
  const { width, height } = map().element().getBoundingClientRect();
  await map().click({
    position: { x: 0.2 * width, y: 0.5 * height },
    force: true,
  });
  await expect
    .poll(() => Number(point().element().ariaValueNow))
    .toBeCloseTo(20, 0);
  await expect.element(map()).toHaveAccessibleName(/Sperrbetrieb\.$/);
  await expect.element(point()).toHaveFocus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(Number(point().element().ariaValueNow)).toBeCloseTo(18, 0);
  expect(drawnCells()).toBe(cells);
});

test("another setting computes the map anew, the last one stays until then", async () => {
  const app = shown("#sim=junction");
  await mapIsThere();
  const cells = drawnCells();
  now(() => app.change({ T: 500 }));
  expect(drawnCells()).toBe(cells);
  await expect.poll(drawnCells).not.toBe(cells);
});

test("the last map has a veil while the next one is late", async () => {
  const app = shown("#sim=junction");
  await mapIsThere();
  const cells = drawnCells();
  const veil = () => document.querySelector(".animate-pulse");
  vi.mocked(computeCells).mockReturnValueOnce(() => {});
  now(() => app.change({ T: 500 }));
  expect(veil()).toBeNull();
  await expect.poll(veil).not.toBeNull();
  expect(drawnCells()).toBe(cells);
  now(() => app.change({ T: 400 }));
  await expect.poll(veil).toBeNull();
  expect(drawnCells()).not.toBe(cells);
});

test("each simulation keeps its choice of axes", async () => {
  const app = shown("#sim=mosfet");
  const axes = page.getByRole("button", { name: /^Achsen: / });
  await expect.element(axes).toHaveTextContent("UDS über UGS");
  await axes.click();
  await page.getByRole("menuitemradio", { name: "T über UGS" }).click();
  await expect.element(axes).toHaveTextContent("T über UGS");
  await expect.element(axes).toHaveAccessibleName("Achsen: T über UGS");
  await expect
    .element(point())
    .toHaveAttribute("aria-valuetext", expect.stringMatching(/300 K$/));
  now(() => app.setSimulation("crystal"));
  await expect.element(axes).toHaveTextContent("ND über T");
  now(() => app.setSimulation("mosfet"));
  await expect.element(axes).toHaveTextContent("T über UGS");
});

test("moving the point draws neither cells nor names anew", async () => {
  const app = shown("#sim=junction&U=-15");
  await mapIsThere();
  vi.mocked(draw.drawNames).mockClear();
  vi.mocked(draw.drawCells).mockClear();
  for (let i = 0; i < 20; i++) now(() => app.change({ U: -15 + i / 10 }));
  expect(draw.drawCells).not.toHaveBeenCalled();
  expect(draw.drawNames).not.toHaveBeenCalled();
});

test("with a metal contact no axis belongs to the p region that is gone", async () => {
  shown("#sim=junction&metal=1");
  await page.getByRole("button", { name: /^Achsen: / }).click();
  await expect.element(page.getByText("ND über U").last()).toBeVisible();
  const items = page.getByRole("option").or(page.getByRole("menuitemradio"));
  const names = items.elements().map(({ textContent }) => textContent);
  expect(names.length).toBeGreaterThan(1);
  expect(names.filter((name) => name?.includes("NA"))).toEqual([]);
});

/** What the map calls the state, and the names of its areas */
async function namesAt(hash: string) {
  shown(hash);
  await mapIsThere();
  const label = map().element().getAttribute("aria-label")!;
  const [, state] = /Aktueller Zustand: (.*)\.$/.exec(label)!;
  const names = vi.mocked(draw.drawNames).mock.lastCall![1];
  return { state, names: names.map(({ text }) => text) };
}
const STRONG_FIELD = "#sim=crystal&ND=1e14&U=14.8&length=5.6e-4";

test("the area of a strong field in silicon has the name of the state in it", async () => {
  const { state, names } = await namesAt(`${STRONG_FIELD}&material=Si`);
  expect(names).toContain(state);
});

test.fails(
  "the area of a strong field in GaAs has the name of the state in it",
  async () => {
    const { state, names } = await namesAt(`${STRONG_FIELD}&material=GaAs`);
    expect(names).toContain(state);
  },
);
