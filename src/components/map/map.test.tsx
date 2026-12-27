import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { EffectsMap } from "./map";

test("the value of the x axis stands over the point and never beside the map, however long it is", async () => {
  const app = renderInApp("#sim=junction", () => (
    <div style={{ width: "310px" }}>
      <EffectsMap pair={["ND", "NA"]} />
    </div>
  ));
  const point = page.getByRole("slider");
  await expect.element(point).toBeVisible();
  const rectOf = (element: Element) => element.getBoundingClientRect();
  const map = rectOf(point.element().parentElement!);
  const pill = point.element().previousElementSibling!;
  let centred = 0;
  for (const ND of [1e14, 4.5e14, 2.35e15, 3e16, 1.25e17, 4.5e18, 1e19]) {
    now(() => app.change({ ND }));
    const [value, at] = [rectOf(pill), rectOf(point.element())];
    const where = pill.textContent!;
    expect(value.width, where).toBeGreaterThan(60);
    expect(value.left, where).toBeGreaterThanOrEqual(map.left - 0.5);
    expect(value.right, where).toBeLessThanOrEqual(map.right + 0.5);
    const off = (value.left + value.right - at.left - at.right) / 2;
    if (Math.abs(off) < 1) centred++;
  }
  expect(centred).toBeGreaterThanOrEqual(3);
});

test("the value of the x axis covers neither a name of the map nor the point at its upper edge", async () => {
  const app = renderInApp("#sim=junction&NA=1e19", () => (
    <EffectsMap pair={["ND", "NA"]} />
  ));
  const point = page.getByRole("slider");
  await expect.element(point).toBeVisible();
  const map = point.element().parentElement!;
  const rectOf = (element: Element) => element.getBoundingClientRect();
  const lowest = rectOf(point.element().previousElementSibling!).bottom;
  expect(app.settings()).toHaveProperty("NA", 1e19);
  expect(lowest).toBeLessThanOrEqual(rectOf(point.element()).top + 0.5);
  expect(lowest).toBeLessThanOrEqual(rectOf(map).top);
});

test("Home and End move the point as they move every slider", async () => {
  renderInApp("#sim=junction&U=0", () => <EffectsMap pair={["U", "ND"]} />);
  const point = page.getByRole("slider");
  await expect.element(point).toBeVisible();
  now(() => (point.element() as HTMLElement).focus());
  const share = () => Number(point.element().getAttribute("aria-valuenow"));
  const middle = share();
  await userEvent.keyboard("{End}");
  expect(share()).toBeGreaterThan(middle + 1);
  await userEvent.keyboard("{Home}");
  expect(share()).toBe(0);
  await userEvent.keyboard("{PageUp}");
  expect(share()).toBeCloseTo(20, 0);
  await userEvent.keyboard("{PageDown}");
  expect(share()).toBe(0);
});
