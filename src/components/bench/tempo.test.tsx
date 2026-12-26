import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { TEMPO } from "~/lib/time";

import { Tempo } from "./tempo";

beforeEach(() => page.viewport(1440, 900));

const render = () => renderInApp("#sim=junction", () => <Tempo />);
const slider = (name: string) => page.getByRole("slider", { name });
const button = (name: RegExp | string) => page.getByRole("button", { name });
const field = (name: string) => page.getByRole("textbox", { name });

test("the size of a step and the pace of the particles go from one of their values to the next", async () => {
  const app = render();
  slider("Schrittweite").element().focus();
  await userEvent.keyboard("{ArrowRight}");
  expect(app.tempo.now()).toEqual({ ...TEMPO.junction, step: 0.1 });
  // 0.1 s here, with 1 s of the device in 50 000 s
  await expect
    .element(slider("Schrittweite"))
    .toHaveAttribute("aria-valuetext", "2,00 µs");
  slider("Teilchen und Ströme").element().focus();
  await userEvent.keyboard("{ArrowLeft}");
  expect(app.tempo.now()).toMatchObject({ step: 0.1, particles: 0.5 });
  await expect
    .element(slider("Teilchen und Ströme"))
    .toHaveAttribute("aria-valuetext", "0,5×");
  await userEvent.click(button("Auf Standard zurücksetzen"));
  expect(app.tempo.now()).toEqual(TEMPO.junction);
  await expect
    .element(button("Auf Standard zurücksetzen"))
    .not.toBeInTheDocument();
});

test("a step is typed in the time of the device, its range too", async () => {
  const app = render();
  await userEvent.click(button(/^Schrittweite: /));
  await expect.element(field("Schrittweite")).toHaveValue("1");
  await expect
    .element(field("Schrittweite"))
    .toHaveAccessibleDescription("Bereich 200 ns bis 20,0 µs");
  await userEvent.keyboard("4");
  expect(app.tempo.now().step).toBeCloseTo(0.2, 12);
  await userEvent.keyboard("0");
  await expect
    .element(field("Schrittweite"))
    .toHaveAccessibleDescription(/Außerhalb des Bereichs/);
  expect(app.tempo.now().step).toBe(0.05);
  await userEvent.fill(field("Schrittweite"), "x");
  await expect
    .element(field("Schrittweite"))
    .toHaveAccessibleDescription(/Keine lesbare Zahl/);
  expect(app.tempo.now().step).toBe(0.05);
});

test("what is typed keeps the unit in which the field opened, also where its value alone would have another", async () => {
  const app = render();
  await userEvent.click(button(/^Schrittweite: 1,00 µs/));
  await userEvent.keyboard("0,25");
  await expect
    .element(field("Schrittweite"))
    .toHaveAccessibleDescription("Bereich 200 ns bis 20,0 µs");
  expect(app.tempo.now().step).toBeCloseTo(0.0125, 12);
  await userEvent.keyboard("{Enter}");
  await userEvent.click(button(/^Schrittweite: 250 ns/));
  await expect.element(field("Schrittweite")).toHaveValue("250");
});

test("an own slow motion ends the automatic one, until it is switched on again", async () => {
  const app = render();
  await userEvent.click(button(/^Zeitlupe: /));
  await userEvent.keyboard("20k{Enter}");
  expect(app.tempo.now()).toMatchObject({ slow: 2e4, auto: false });
  await userEvent.click(page.getByRole("switch"));
  expect(app.tempo.now()).toMatchObject({ slow: 2e4, auto: true });
});
