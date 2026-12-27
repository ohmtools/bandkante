import type { Locator, Page } from "@playwright/test";
import { type App, expect } from "./app";

/** A link; what it leaves out has its default, and `c.<name>` is a constant. */
export function link(
  sim: string,
  given: Record<string, unknown> = {},
  lens?: string,
) {
  const all = Object.entries<unknown>({
    sim,
    ...given,
    ...(lens && { lens }),
  });
  return `#${new URLSearchParams(all.map(([key, value]) => [key, value === true ? "1" : String(value)]))}`;
}

/** Another link in an open page only changes the hash, and what was there before stays for a moment: this loads the app anew. */
export async function openAnew(app: App, hash: string) {
  await app.page.goto("about:blank");
  await app.open(hash);
}

/** What one touches on the bench, by simulation. `setup` stands behind a button on the phone. */
export const BENCHES = [
  {
    sim: "crystal",
    setup: ["Temperatur", "Donatoren", "Licht", "Akzeptoren"],
    tiles: [
      "Si Material, Material wählen",
      /Lebensdauer, Rekombinationszentren$/,
    ],
    widths: ["Länge des Stabs"],
    sources: ["Spannung"],
    lenses: ["Bänder", "Dichten"],
    badges: ["Leitfähigkeit", "Stromdichte"],
  },
  {
    sim: "junction",
    setup: ["Temperatur", "p-Gebiet", "Licht", "n-Gebiet"],
    tiles: [
      "Si Material, Material wählen",
      /Lebensdauer, Rekombinationszentren$/,
    ],
    widths: ["Weite des p-Gebiets", "Weite des n-Gebiets"],
    sources: ["Spannung"],
    lenses: ["Bänder", "Feld und Ladung", "Dichten"],
    badges: ["Stromdichte"],
  },
  {
    sim: "bipolar",
    setup: ["Temperatur", "Emitter", "Basis", "Kollektor"],
    tiles: ["Typ: npn", /Lebensdauer, Rekombinationszentren$/],
    widths: ["Weite des Emitters", "Weite der Basis", "Weite des Kollektors"],
    sources: ["Basis–Emitter", "Kollektor–Emitter"],
    lenses: ["Bänder", "Dichten", "Ströme", "Feld und Ladung"],
    badges: ["Emitterstromdichte", "Basisstromdichte", "Kollektorstromdichte"],
  },
  {
    sim: "mosfet",
    setup: ["Temperatur", "Substrat", "Oxid"],
    tiles: ["Typ: nFET", "ohne Kanaldotierung"],
    widths: ["Kanallänge"],
    sources: ["Substrat–Source", "Gate", "Drain–Source"],
    lenses: ["Quer unter dem Gate", "Längs des Kanals"],
    badges: ["Drainstrom je µm Weite"],
  },
] as const;

export type Box = { x: number; y: number; width: number; height: number };

export async function boxOf(one: Locator): Promise<Box> {
  const box = await one.boundingBox();
  expect(box, `${one} is on the screen`).not.toBeNull();
  return box!;
}

export const middle = ({ x, y, width, height }: Box) => ({
  x: x + width / 2,
  y: y + height / 2,
});

export const apart = (a: Box, b: Box, slack = 0.5) =>
  a.x + a.width <= b.x + slack ||
  b.x + b.width <= a.x + slack ||
  a.y + a.height <= b.y + slack ||
  b.y + b.height <= a.y + slack;

/** Percent of a slider, as a screen reader says it */
export const percent = async (slider: Locator) =>
  Number(await slider.getAttribute("aria-valuenow"));

/** A handle moves on with its region after a change: waits until it has stood still for some frames. */
const atRest = (one: Locator) =>
  one.evaluate(
    (element) =>
      new Promise<void>((done) => {
        let [last, still] = [NaN, 0];
        const look = () => {
          const { x } = element.getBoundingClientRect();
          still = x === last ? still + 1 : 0;
          last = x;
          if (still < 15) requestAnimationFrame(look);
          else done();
        };
        look();
      }),
  );

/** Drags with the mouse from the middle of `from` */
export async function drag(page: Page, from: Locator, by: number, steps = 4) {
  await atRest(from);
  const { x, y } = middle(await boxOf(from));
  await page.mouse.move(x, y);
  await page.mouse.down();
  // Outside of the window Firefox loses the mouse of a test.
  const end = Math.min(Math.max(x + by, 0), page.viewportSize()!.width - 1);
  await page.mouse.move(end, y, { steps });
  await page.mouse.up();
}

/** The whole picture of the device takes presses under this name. */
export const surface = (page: Page) =>
  page.getByRole("group", { name: /^(Tippen|Tap)/ });

/** Puts the read head at a share of the width of the device, below the names of the handles. */
export async function readAt({ page }: App, share: number) {
  const { width, height } = await boxOf(surface(page));
  const position = { x: share * width, y: 0.6 * height };
  await surface(page).click({ position });
  // What is under the pointer would be read instead.
  await page.mouse.move(0, 0);
}

export const steps = (app: App) => ({
  back: app.button("Schritt zurück"),
  pause: app.button("Pause"),
  forward: app.button("Schritt vor"),
  speed: app.button(/^Geschwindigkeit: /),
});

/** All boxes of the same moment: a popup may still be on its way in */
export const boxesOf = async (page: Page, all: Locator[]): Promise<Box[]> =>
  page.evaluate(
    (elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element!.getBoundingClientRect();
        return { x, y, width, height };
      }),
    await Promise.all(all.map((one) => one.elementHandle())),
  );

type Touchable = Box & { name: string };

/** All buttons, sliders and tabs one sees, without what lies on a track or in the device on purpose */
export const touchables = (page: Page): Promise<Touchable[]> =>
  page.evaluate(() => {
    const device = document
      .querySelector('[role="img"][aria-label^="Eff"]')!
      .getBoundingClientRect();
    return [...document.querySelectorAll("button, [role=slider], [role=tab]")]
      .map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const name =
          element.getAttribute("aria-label") ?? element.textContent ?? "";
        return { element, name, x, y, width, height };
      })
      .filter(
        ({ element, name, x, y, width, height }) =>
          width > 0 &&
          height > 0 &&
          getComputedStyle(element).visibility === "visible" &&
          // A sidebar scrolls by itself.
          !element.closest("[inert], aside, [role=region]") &&
          !/(Regler dorthin setzen|move the slider there)$/.test(name) &&
          !(
            x + width / 2 >= device.left &&
            x + width / 2 <= device.right &&
            y + height / 2 >= device.top &&
            y + height / 2 <= device.bottom
          ),
      )
      .map(({ name, x, y, width, height }) => ({ name, x, y, width, height }));
  });

export function expectApart(all: Touchable[]) {
  const pairs = all.flatMap((a, i) =>
    all
      .slice(i + 1)
      .filter((b) => !apart(a, b))
      .map((b) => `${a.name} / ${b.name}`),
  );
  expect(pairs, "on top of each other").toEqual([]);
}

/** Where the bench has another form each time */
export const SIZES = [
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 834, height: 1194 },
  { width: 1194, height: 834 },
  { width: 1194, height: 667 },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
];
