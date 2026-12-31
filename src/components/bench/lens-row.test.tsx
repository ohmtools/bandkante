import { expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInApp } from "~/components/testing";

import { LensRow } from "./lens-row";
import { SimulationContext } from "./simulation";

const WIDE = "700px";
const NARROW = "340px";
const tab = () => page.getByRole("tab", { selected: true });
const menu = () => page.getByRole("button", { name: /^Linse: / });

/** The row in a box: after `resize` the layout is new and what is gone has lost the focus, before the next picture */
async function rowIn(width: string) {
  let box!: HTMLDivElement;
  renderInApp("#sim=mosfet", () => (
    <SimulationContext value="mosfet">
      <div ref={box} style={{ width }}>
        <LensRow />
      </div>
    </SimulationContext>
  ));
  const resize = async (width: string) => {
    // Right after a picture there is time until the next one.
    await new Promise(requestAnimationFrame);
    await new Promise((done) => setTimeout(done, 1));
    box.style.width = width;
    box.getBoundingClientRect();
    await new Promise((done) => setTimeout(done));
  };
  await expect.element(width === WIDE ? tab() : menu()).toBeVisible();
  return { resize };
}

test.each([
  ["menu", WIDE, NARROW, tab, menu],
  ["tab", NARROW, WIDE, menu, tab],
])(
  "the %s that comes has the focus of what goes, also where the browser has already taken it",
  async (_, from, to, gone, here) => {
    const { resize } = await rowIn(from);
    (gone().element() as HTMLElement).focus();
    await resize(to);
    await expect.element(here()).toHaveFocus();
  },
);

test("who has left the lens before does not get back to it", async () => {
  const { resize } = await rowIn(WIDE);
  const one = tab().element() as HTMLElement;
  one.focus();
  one.blur();
  await resize(NARROW);
  await expect.element(menu()).toBeVisible();
  await new Promise(requestAnimationFrame);
  await new Promise(requestAnimationFrame);
  expect(document.activeElement).toBe(document.body);
});

const renderIn = async (simulation: "junction" | "bipolar", width: number) => {
  renderInApp(`#sim=${simulation}`, () => (
    <SimulationContext value={simulation}>
      <div style={{ width: `${width}px` }}>
        <LensRow />
      </div>
    </SimulationContext>
  ));
  await document.fonts.ready;
  await expect.element(tab().or(menu())).toBeVisible();
};
const areTabsWhole = () => {
  const list = page.getByRole("tablist").element();
  return list.scrollWidth <= list.clientWidth;
};

test.each([
  ["bipolar", 500],
  ["bipolar", 540],
  ["bipolar", 576],
  ["bipolar", 592],
  ["junction", 500],
  ["junction", 512],
  ["junction", 520],
] as const)(
  "%s: in a row of %i px the lenses are a menu, or tabs with whole names",
  async (simulation, width) => {
    await renderIn(simulation, width);
    expect(menu().elements().length > 0 || areTabsWhole()).toBe(true);
  },
);

test("in a row with room for them the five lenses of the transistor stay tabs", async () => {
  await renderIn("bipolar", 700);
  await expect.element(tab()).toBeVisible();
  expect(areTabsWhole()).toBe(true);
});
