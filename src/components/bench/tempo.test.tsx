import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { TEMPO } from "~/lib/time";
import { now } from "~/state/testing";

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

/** Stored charge flows off, in the pause: time goes on by steps. */
function switchedIntoReverse() {
  const app = renderInApp("#sim=junction&U=0.6", () => <Tempo />);
  now(() => {
    app.clock.toggle();
    app.change({ U: -5 });
  });
  const change = app.current()!;
  const stepBehindRecovery = () => {
    while (app.clock.t() <= change.recovery!) now(() => app.clock.step(1));
  };
  return { app, change, stepBehindRecovery };
}

test.fails(
  "a typed step is taken as it is typed, also where the slow motion has changed since the field opened",
  async () => {
    const { app, stepBehindRecovery } = switchedIntoReverse();
    const before = app.tempo.slow();
    await userEvent.click(button(/^Schrittweite: /));
    stepBehindRecovery();
    expect(app.tempo.slow()).toBeLessThan(before);
    await userEvent.keyboard("300n{Enter}");
    expect(app.tempo.now().step / app.tempo.slow()).toBeCloseTo(300e-9, 12);
  },
);

test.fails(
  "how long a process takes counts the slower part while stored charge flows off",
  async () => {
    const { app, change } = switchedIntoReverse();
    const about = page.getByText(/^Vorgang: etwa/);
    await expect.element(about).toBeVisible();
    const seconds = Number(
      /etwa ([\d,]+) s/.exec(about.element().textContent)![1].replace(",", "."),
    );
    const untilRecovery = change.recovery! * app.tempo.slow();
    const rest = (change.duration - change.recovery!) * app.tempo.now().slow;
    expect(seconds).toBeGreaterThanOrEqual(untilRecovery);
    expect(seconds).toBeLessThanOrEqual(1.05 * (untilRecovery + rest));
  },
);

test("a process without stored charge takes three lifetimes in the slow motion that is set", async () => {
  const app = render();
  now(() => app.change({ U: 0.6 }));
  await expect.element(page.getByText("Vorgang: etwa 1,5 s")).toBeVisible();
});

test.fails(
  "the automatic slow motion switched off and on again lets nobody wait longer than six seconds once the diode has recovered",
  async () => {
    const { app, change, stepBehindRecovery } = switchedIntoReverse();
    await userEvent.click(page.getByRole("switch"));
    await userEvent.click(page.getByRole("switch"));
    expect(app.tempo.now().auto).toBe(true);
    stepBehindRecovery();
    const rest = change.duration - change.recovery!;
    expect(rest * app.tempo.slow()).toBeLessThanOrEqual(6);
  },
);

test("the automatic slow motion switched off stays as it is, behind the recovery, too", async () => {
  const { app, stepBehindRecovery } = switchedIntoReverse();
  const { slow } = app.tempo;
  const before = slow();
  await userEvent.click(page.getByRole("switch"));
  stepBehindRecovery();
  expect(slow()).toBe(before);
});
