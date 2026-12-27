import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { Device } from "./device";

const shown = (hash: string, { width = 900, height = 230 } = {}) =>
  renderInApp(hash, () => (
    <div style={{ width: `${width}px`, height: `${height}px` }}>
      <Device />
    </div>
  ));

const surface = () => page.getByRole("group", { name: /^Tippen/ });
const remove = () => page.getByRole("button", { name: "Lesekopf entfernen" });

test.each([
  ["#sim=mosfet&UGS=0", "Sperrbereich, Unterschwelle"],
  ["#sim=junction", "Gleichgewicht"],
  ["#sim=bipolar", "Aktiv-normal"],
])(
  "%s: the name of the effect stays whole in the narrowest device",
  async (hash, effect) => {
    shown(hash, { width: 288, height: 160 });
    await expect
      .element(page.getByRole("img", { name: `Effekt: ${effect}` }))
      .toBeVisible();
    const name = page.getByText(effect).element().getBoundingClientRect();
    const device = document.querySelector(".device")!.getBoundingClientRect();
    expect(name.left - device.left).toBeGreaterThanOrEqual(7.9);
    expect(device.right - name.right).toBeGreaterThanOrEqual(7.9);
  },
);

test("a press on a value opens its formula and sets no read head", async () => {
  const app = shown("#sim=junction&material=GaAs&U=1.3");
  await page.getByRole("button", { name: /^λ = / }).click();
  await expect.element(page.getByRole("dialog")).toBeVisible();
  expect(app.readHead()).toBeNull();
});

test("the diffusion length shows its value with the focus or the mouse on its arrow", async () => {
  shown("#sim=bipolar");
  const value = page.getByRole("button", { name: /^Ln = / });
  const opacity = () => getComputedStyle(value.element()).opacity;
  expect(opacity()).toBe("0");
  now(() => (value.element() as HTMLElement).focus());
  expect(opacity()).toBe("1");
  now(() => (value.element() as HTMLElement).blur());
  expect(opacity()).toBe("0");
  await surface().hover({ position: { x: 300, y: 225 } });
  expect(opacity()).toBe("1");
});

test("nothing stands on the device while two crystals meet", async () => {
  const app = shown("#sim=junction");
  now(() => app.setReadHead(0.3));
  await expect.element(remove()).toBeVisible();
  now(app.guide.apply);
  await expect.element(remove()).not.toBeInTheDocument();
  await expect.element(page.getByText("Gleichgewicht")).not.toBeInTheDocument();
});

test("the arrow keys lead to both ends and not beyond, with Alt they are not for the device", async () => {
  const app = shown("#sim=junction");
  now(() => app.setReadHead(0.985));
  now(() => (surface().element() as HTMLElement).focus());
  await userEvent.keyboard("{ArrowRight}{ArrowRight}{ArrowRight}");
  expect(app.readHead()).toBe(1);
  await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
  expect(app.readHead()).toBe(1);
  await remove().click();
  await expect.element(surface()).toHaveFocus();
});

test("Shift and an arrow key move the lamp by as much inside a depletion zone as beside it", async () => {
  const app = shown("#sim=junction&light=0.5&U=-5");
  const lamp = () =>
    page.getByRole("img", { name: "Lampe seitlich ziehen" }).element();
  const at = () => {
    const { left, width } = lamp().getBoundingClientRect();
    return left + width / 2;
  };
  now(() => (surface().element() as HTMLElement).focus());
  const before = at();
  await userEvent.keyboard("{Shift>}{ArrowRight}{ArrowRight}{/Shift}");
  await expect.poll(() => at() - before).toBeCloseTo(18, 0);
  expect(app.readHead()).toBeNull();
});

test("in the device of a phone a press on the lamp at the edge takes hold of it and sets no read head", async () => {
  const app = shown("#sim=junction&light=0.5&lamp=0", { width: 330 });
  const lamp = page.getByRole("img", { name: "Lampe seitlich ziehen" });
  await expect.element(lamp).toBeVisible();
  const { left, width } = lamp.element().getBoundingClientRect();
  const from = surface().element().getBoundingClientRect().left;
  await surface().click({ position: { x: left + width / 2 - from, y: 4 } });
  expect(app.readHead()).toBeNull();
});
