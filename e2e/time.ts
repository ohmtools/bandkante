import type { Locator, Page } from "@playwright/test";
import { expect, frames, picture, type App } from "./app";

/** The junction at the start, without the thought experiment that takes the place of the device at the first visit */
const noFirstVisit = () => localStorage.setItem("bandkante:intro", "true");

/** The old version measures its layout, which WebKit reports when the chart over the time comes. */
const quietOld = () =>
  window.addEventListener("error", (event) => {
    if (event.message.includes("ResizeObserver loop")) event.preventDefault();
  });

export async function prepare({ page }: { page: Page }) {
  await page.addInitScript(noFirstVisit);
  if (process.env.OLD) await page.addInitScript(quietOld);
}

const UNITS: Record<string, number> = {
  fs: 1e-15,
  ps: 1e-12,
  ns: 1e-9,
  µs: 1e-6,
  ms: 1e-3,
  s: 1,
};

export const speed = (app: App) => app.button(/^Geschwindigkeit: /);

/** Seconds since the change began, which the speed button tells on the desktop while a process runs */
export async function realTime(app: App): Promise<number | null> {
  const name = (await speed(app).getAttribute("aria-label")) ?? "";
  const [, number, unit] = name.match(/, ([\d,]+) ([fpnµm]?s)/) ?? [];
  return unit ? Number(number.replace(",", ".")) * UNITS[unit] : null;
}

/** Works in the panel of the speed and closes it again */
export async function inSpeedPanel(app: App, then: () => Promise<void>) {
  await app.press(speed(app));
  await expect(app.value("Zeitlupe")).toBeVisible();
  await then();
  await app.page.keyboard.press("Escape");
  await expect(app.value("Zeitlupe")).toBeHidden();
}

export async function slowMotion(app: App, ratio: string) {
  await inSpeedPanel(app, () => app.type("Zeitlupe", ratio));
  if (ratio !== "1") await expect(speed(app)).toContainText(ratio);
}

export async function pause(app: App) {
  await app.press(app.button("Pause"));
  await expect(app.button("Weiter")).toBeVisible();
}

export async function step(app: App, name: "vor" | "zurück", times = 1) {
  for (let i = 0; i < times; i++)
    await app.press(app.button(`Schritt ${name}`));
}

export const current = (app: App) => app.computed("Stromdichte");

/** The number of a value on the bench: "−4,9·10⁻⁸ A/cm²" is −4.9e-8, "12,3 mA/cm²" is 0.0123 */
export function numberOf(text: string): number {
  const raised = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const plain = text
    .replaceAll("−", "-")
    .replace("⁻", "-")
    .replace(/[⁰¹²³⁴-⁹]/g, (digit) => String(raised.indexOf(digit)))
    .replaceAll(",", ".");
  const [, number, power] =
    plain.match(/(-?\d+(?:\.\d+)?)(?:\s*·\s*10\s*(-?\d+))?/) ?? [];
  const [, prefix = ""] = plain.match(/[\d)]\s+([fpnµmk]?)[AVmsW]/) ?? [];
  const scale: Record<string, number> = {
    f: 1e-15,
    p: 1e-12,
    n: 1e-9,
    µ: 1e-6,
    m: 1e-3,
    k: 1e3,
    "": 1,
  };
  return Number(number) * 10 ** Number(power ?? 0) * scale[prefix];
}

export const currentNow = async (app: App) =>
  numberOf(await current(app).innerText());

/** The current the settings lead to: the result in the formula, which does not wait for the process */
export async function finalCurrent(app: App) {
  await app.press(current(app));
  const formula = app.page.getByRole("dialog", {
    name: "Formel zu Stromdichte",
  });
  const result = await formula
    .getByText("Ergebnis")
    .locator("xpath=following-sibling::*")
    .innerText();
  await app.page.keyboard.press("Escape");
  await expect(formula).toBeHidden();
  return result;
}

export const curve = (app: App) =>
  app.page.getByRole("img", { name: "Strom über der Zeit" });

/** What a running process changes on the screen */
const seen = (app: App): Record<string, () => Promise<unknown>> => ({
  current: () => current(app).innerText(),
  device: () => picture(app.device),
  lens: () => picture(app.lens),
  // The phone has no room for these two. The curve is drawn up to the time shown.
  ...(!app.phone && {
    time: () => realTime(app),
    curve: async () =>
      (await curve(app).locator("path").last().boundingBox())?.width,
  }),
});

export async function look(app: App) {
  const values: Record<string, unknown> = {};
  for (const [what, read] of Object.entries(seen(app)))
    values[what] = await read();
  return values;
}

/** Everything becomes different from `before` */
export async function movesOn(app: App, before: Record<string, unknown>) {
  for (const [what, read] of Object.entries(seen(app)))
    await expect.poll(read, { message: what }).not.toBe(before[what]);
}

/** Nothing changes, however long one waits */
export async function standsStill(app: App) {
  const before = await look(app);
  await frames(app.page);
  expect(await look(app)).toEqual(before);
  return before;
}

/** How many pixels of a canvas have the colour of a token, from its left edge to a share of its width */
export const pixelsOf = (canvas: Locator, token: string, to = 1) =>
  canvas.evaluate(
    (element, [name, share]) => {
      const probe = document.createElement("canvas");
      probe.width = probe.height = 1;
      const one = probe.getContext("2d")!;
      one.fillStyle = getComputedStyle(document.documentElement)
        .getPropertyValue(`--${name}`)
        .trim();
      one.fillRect(0, 0, 1, 1);
      const [r, g, b] = one.getImageData(0, 0, 1, 1).data;
      const { width, height } = element as HTMLCanvasElement;
      const { data } = (element as HTMLCanvasElement)
        .getContext("2d")!
        .getImageData(0, 0, width, height);
      let count = 0;
      for (let i = 0; i < data.length; i += 4)
        if (
          (i / 4) % width < share * width &&
          Math.abs(data[i] - r) < 3 &&
          Math.abs(data[i + 1] - g) < 3 &&
          Math.abs(data[i + 2] - b) < 3
        )
          count++;
      return count;
    },
    [token, to] as const,
  );

/** Types a value in the pause and waits until a step can go on from it */
export async function changeInPause(app: App, name: string, text: string) {
  await expect(app.button("Weiter")).toBeVisible();
  await app.type(name, text);
  await frames(app.page);
}
