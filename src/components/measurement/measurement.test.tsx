import { beforeEach, expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import Measurement from "./measurement";

beforeEach(() => page.viewport(330, 1200));

const shown = (hash: string) => renderInApp(hash, () => <Measurement />);
const card = () =>
  document.querySelector<HTMLElement>("[aria-live=polite]")!.textContent;
const rows = () =>
  page
    .getByRole("definition")
    .elements()
    .map((row) => row.querySelector("button")!.ariaLabel!.split(":")[0]);
const scale = (name: string) => page.getByRole("tab", { name, exact: true });

test("the card tells the effect with number and page, then two hints", async () => {
  const app = shown("#sim=junction&U=0.45");
  expect(card()).toMatch(
    /^Ideale DiodeK3\.3Diffusion .*S\. 138–139DiffusionskapazitätK3\.9.*Wärme statt LichtK3\.13/,
  );
  now(() => app.setSimulation("bipolar"));
  expect(card()).toMatch(
    /^Aktiv-normalBE in Durchlass.*Gezeichnet rekombiniert 1 von 20 Elektronen, in Wirklichkeit 21 von 100.000\./,
  );
  now(() => app.change({ type: "pnp", tau0: 1e-8, WB: 20e-4 }));
  expect(card()).toMatch(/28 von 10.000 der Löcher kommen am Kollektor an\./);
});

test("each device lists its own values, the crystal under light those of equilibrium", async () => {
  const app = shown("#sim=crystal");
  expect(rows()).toEqual([
    "Elektronendichte",
    "Löcherdichte",
    "Eigenleitungsdichte",
  ]);
  now(() => app.change({ light: 0.3 }));
  await expect.poll(() => rows()[0]).toBe("Elektronendichte im Gleichgewicht");
  now(() => app.setSimulation("mosfet"));
  expect(rows()).toEqual([
    "Schwellspannung",
    "Sättigungsspannung",
    "Steilheit",
    "Gatestromdichte",
  ]);
});

test("the chart follows device and choice, and keeps its scale", async () => {
  const app = shown("#sim=junction&U=0.45");
  const chart = page.getByRole("img");
  await expect.element(chart).toHaveAccessibleName(/^Kennlinie\. U = 450 mV/);
  await expect.element(scale("log")).toHaveAttribute("aria-selected", "true");
  await scale("linear").click();
  now(() => app.setChart("invC2"));
  await expect.element(chart).toHaveAccessibleName(/^1\/Cs² über U\. /);
  expect(scale("linear").elements()).toHaveLength(0);
  now(() => app.setChart("iv"));
  await expect
    .element(scale("linear"))
    .toHaveAttribute("aria-selected", "true");
  now(() => app.setSimulation("mosfet"));
  await expect.element(chart).toHaveAccessibleName(/^Ausgangskennlinien\. /);
});

test("while stored charge flows off, the current over time and the name of what happens stand there", async () => {
  const app = shown("#sim=junction&U=0.6");
  const current = page.getByRole("img", { name: "Strom über der Zeit" });
  expect(current.elements()).toHaveLength(0);
  now(() => {
    app.clock.toggle();
    app.change({ U: -5 });
  });
  await expect.element(current).toBeVisible();
  expect(card()).toMatch(/^SpeicherladungK3\.11/);
  now(() => app.tempo.set({ ...app.tempo.now(), slow: 5e3, auto: false }));
  for (let i = 0; i < 20; i++) now(() => app.clock.step(1));
  expect(current.elements()).toHaveLength(0);
  expect(card()).toMatch(/^Sperrbetrieb/);
});

test("a process moves the parts of the charts, it makes no new ones", async () => {
  const app = shown("#sim=junction&U=0.6");
  now(() => {
    app.clock.toggle();
    app.change({ U: -5 });
  });
  await expect.poll(() => document.querySelectorAll("circle").length).toBe(1);
  const parts = () => [...document.querySelectorAll("path, circle, dt")];
  const [before, place] = [
    parts(),
    document.querySelector("circle")!.outerHTML,
  ];
  for (let i = 0; i < 20; i++) now(() => app.clock.step(1));
  expect(parts()).toEqual(before);
  expect(document.querySelector("circle")!.outerHTML).not.toBe(place);
});
