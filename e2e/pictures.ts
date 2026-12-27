import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import sharp from "sharp";
import { type App, expect, wholeOf } from "./app";
import { type Box, boxOf, link, openAnew } from "./bench";

export type Rgb = [number, number, number];

/** A part of the screen as one sees it, measured in CSS px */
type Seen = {
  width: number;
  height: number;
  at: (x: number, y: number) => Rgb;
};

const decoded = async (
  shot: Buffer,
  { x, y, width, height }: Box,
): Promise<Seen> => {
  const { data, info } = await sharp(shot)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  // A screenshot begins at the whole pixel before the edge
  const [left, top] = [x - Math.floor(x), y - Math.floor(y)];
  const scale = info.width / Math.ceil(left + width);
  const within = (value: number, size: number) =>
    Math.min(size - 1, Math.max(0, Math.floor(value * scale)));
  return {
    width,
    height,
    at: (x, y) => {
      const i =
        (within(y + top, info.height) * info.width +
          within(x + left, info.width)) *
        3;
      return [data[i]!, data[i + 1]!, data[i + 2]!];
    },
  };
};

export const seen = async (target: Locator) =>
  decoded(await target.screenshot(), await boxOf(target));

/** A piece of the page, from whole px */
export const seenAt = async (page: Page, clip: Box) =>
  decoded(await page.screenshot({ clip }), clip);

export const like = (a: Rgb, b: Rgb, by = 6) =>
  a.every((value, k) => Math.abs(value - b[k]!) <= by);

/** A colour of the design in the present scheme */
export const token = (page: Page, name: string): Promise<Rgb> =>
  page.evaluate((name) => {
    const probe = new OffscreenCanvas(1, 1).getContext("2d")!;
    probe.fillStyle = getComputedStyle(document.documentElement)
      .getPropertyValue(`--${name}`)
      .trim();
    probe.fillRect(0, 0, 1, 1);
    const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!];
  }, name);

/** The pixels of a canvas that have the colour of a token and at least this `alpha`, between two shares of its width: the row of each (0 top, 1 bottom), and their share of all */
export const inColour = async (
  canvas: Locator,
  name: string,
  { from = 0, to = 1, by = 2, alpha = 201 } = {},
) =>
  (await wholeOf(canvas)).evaluate(
    (whole, { colour, from, to, by, alpha }) => {
      const left = Math.floor(from * whole.width);
      const width = Math.max(1, Math.floor(to * whole.width) - left);
      const { data } = whole
        .getContext("2d")!
        .getImageData(left, 0, width, whole.height);
      const rows: number[] = [];
      for (let i = 0; i < data.length; i += 4)
        if (
          data[i + 3]! >= alpha &&
          colour.every((value, k) => Math.abs(data[i + k]! - value) <= by)
        )
          rows.push(Math.floor(i / 4 / width) / whole.height);
      return { rows, share: (rows.length * 4) / data.length };
    },
    { colour: await token(canvas.page(), name), from, to, by, alpha },
  );

export const mixed = (over: Rgb, under: Rgb, opacity: number) =>
  over.map((value, k) =>
    Math.round(value * opacity + under[k]! * (1 - opacity)),
  ) as Rgb;

/** Share of the pixels along a line that have this colour */
export function along(
  image: Seen,
  colour: Rgb,
  [x0, y0]: [number, number],
  [x1, y1]: [number, number],
  by?: number,
) {
  const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0)));
  let hits = 0;
  for (let i = 0; i <= n; i++) {
    const [x, y] = [x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n];
    if (like(image.at(x, y), colour, by)) hits++;
  }
  return hits / (n + 1);
}

/** Share of a column in this colour, wherever it lies within a pixel beside x */
export const column = (image: Seen, colour: Rgb, x: number, by?: number) =>
  Math.max(
    ...[-1.5, -1, -0.5, 0, 0.5, 1, 1.5].map((d) =>
      along(image, colour, [x + d, 1], [x + d, image.height - 2], by),
    ),
  );

/** Middle and size (in px²) of everything in this colour, or of what lies this near to a place */
export function spot(
  image: Seen,
  colour: Rgb,
  by?: number,
  near?: { x: number; y: number; within: number },
) {
  let [n, sx, sy] = [0, 0, 0];
  for (let y = 0.25; y < image.height; y += 0.5)
    for (let x = 0.25; x < image.width; x += 0.5) {
      if (near && Math.hypot(x - near.x, y - near.y) > near.within) continue;
      if (!like(image.at(x, y), colour, by)) continue;
      n++;
      sx += x;
      sy += y;
    }
  return { size: n / 4, x: sx / n, y: sy / n };
}

export type Written = {
  text: string;
  x0: number;
  x1: number;
  /** Middle of the letters */
  y: number;
  height: number;
  font: string;
  turned: boolean;
};

/** Before the app opens: notes what is written on canvases, and how often each is drawn. */
export const noteWriting = (page: Page) =>
  page.addInitScript(() => {
    type Note = {
      text: string;
      x0: number;
      x1: number;
      y: number;
      height: number;
      font: string;
      turned: boolean;
      size: number;
    };
    const notes = new WeakMap<HTMLCanvasElement, Note[]>();
    const counts = new WeakMap<HTMLCanvasElement, number>();
    const start = (canvas: HTMLCanvasElement) => {
      notes.set(canvas, []);
      counts.set(canvas, (counts.get(canvas) ?? 0) + 1);
    };
    const proto = CanvasRenderingContext2D.prototype;
    const { clearRect, fillText } = proto;
    proto.clearRect = function (...rect) {
      start(this.canvas as HTMLCanvasElement);
      return clearRect.apply(this, rect);
    };
    const size = Object.getOwnPropertyDescriptor(
      HTMLCanvasElement.prototype,
      "width",
    )!;
    Object.defineProperty(HTMLCanvasElement.prototype, "width", {
      ...size,
      set(this: HTMLCanvasElement, value: number) {
        start(this);
        size.set!.call(this, value);
      },
    });
    proto.fillText = function (text, x, y, ...rest) {
      const canvas = this.canvas as HTMLCanvasElement;
      const { width } = this.measureText(text);
      const from =
        this.textAlign === "right" || this.textAlign === "end"
          ? x - width
          : this.textAlign === "center"
            ? x - width / 2
            : x;
      const px = Number(/([\d.]+)px/.exec(this.font)![1]);
      const middle = this.textBaseline === "middle" ? y : y - px * 0.35;
      const matrix = this.getTransform();
      const scale = canvas.clientWidth ? canvas.width / canvas.clientWidth : 1;
      const a = matrix.transformPoint(new DOMPoint(from, middle));
      const b = matrix.transformPoint(new DOMPoint(from + width, middle));
      const turned = Math.abs(a.x - b.x) < Math.abs(a.y - b.y);
      const list = notes.get(canvas) ?? [];
      notes.set(canvas, list);
      list.push({
        text,
        x0: a.x / scale,
        x1: b.x / scale,
        y: (turned ? (a.y + b.y) / 2 : a.y) / scale,
        height: turned ? Math.abs(a.y - b.y) / scale : px * 0.75,
        font: this.font,
        turned,
        size: px,
      });
      return fillText.call(this, text, x, y, ...rest);
    };
    Object.assign(window, {
      writtenOn: (canvas: HTMLCanvasElement) => notes.get(canvas) ?? [],
      timesDrawn: (canvas: HTMLCanvasElement) => counts.get(canvas) ?? 0,
    });
  });

type Notebook = {
  writtenOn: (canvas: Element) => (Written & { size: number })[];
  timesDrawn: (canvas: Element) => number;
};

/** What stands on a canvas now; a symbol with its subscript is one text, like "W_L". */
export async function written(canvas: Locator): Promise<Written[]> {
  const all = await canvas.evaluate((element) =>
    (window as unknown as Notebook).writtenOn(element),
  );
  const joined: (Written & { size: number; base: number })[] = [];
  for (const one of all) {
    const last = joined.at(-1);
    const lower = last ? one.y + one.size * 0.35 - last.base : 0;
    if (last && !one.turned && Math.abs(one.x0 - last.x1) <= 1.5) {
      if (one.size < last.size && lower > 1 && lower <= 5) {
        last.text += `_${one.text}`;
        last.x1 = one.x1;
        continue;
      }
      if (Math.abs(lower) < 0.1) {
        last.text += one.text;
        last.x1 = one.x1;
        continue;
      }
    }
    joined.push({ ...one, base: one.y + one.size * 0.35 });
  }
  return joined;
}

/** What stands on all pictures of a panel, measured from the upper left of `on` */
export async function writtenIn(panel: Locator, on: Locator) {
  const { x, y } = await boxOf(on);
  const all: Written[] = [];
  for (const canvas of await panel.locator("canvas").all()) {
    const box = await boxOf(canvas);
    for (const one of await written(canvas))
      all.push({
        ...one,
        x0: one.x0 + box.x - x,
        x1: one.x1 + box.x - x,
        y: one.y + box.y - y,
      });
  }
  return all;
}

export const timesDrawn = (canvas: Locator) =>
  canvas.evaluate((element) =>
    (window as unknown as Notebook).timesDrawn(element),
  );

export const texts = async (canvas: Locator) =>
  (await written(canvas)).map(({ text }) => text);

/** Pairs of texts of which one lies on the other, or that leave the picture */
export function clashes(all: Written[], width: number, height: number) {
  const found = all
    .filter(
      ({ x0, x1, y }) => x0 < -0.5 || x1 > width + 0.5 || y < 4 || y > height,
    )
    .map(({ text }) => `${text} leaves the picture`);
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1))
      if (
        Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 &&
        Math.abs(a.y - b.y) < Math.min(a.height, b.height)
      )
        found.push(`${a.text} on ${b.text}`);
  return found;
}

/** The words in an element and the places where they stand, measured from its upper left */
export const wordsIn = (target: Locator): Promise<(Box & { text: string })[]> =>
  target.evaluate((element) => {
    const { left, top } = element.getBoundingClientRect();
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const found = [];
    while (walker.nextNode()) {
      const text = walker.currentNode.textContent!.trim();
      if (!text) continue;
      const range = document.createRange();
      range.selectNodeContents(walker.currentNode);
      const { x, y, width, height } = range.getBoundingClientRect();
      found.push({ text, x: x - left, y: y - top, width, height });
    }
    return found;
  });

type Reference<Given, Expected> = {
  letters?: Record<string, Record<string, string>>;
  cases: {
    name: string;
    sim: string;
    given: Given;
    axes?: [string, string];
    chart?: string;
    log?: boolean;
    constants?: Record<string, number>;
    expected: Expected;
  }[];
};

export const reference = <Given, Expected>(
  file: string,
): Reference<Given, Expected> =>
  JSON.parse(
    readFileSync(
      new URL(`../test/reference/${file}.json`, import.meta.url),
      "utf8",
    ),
  );

export const show = (app: App, sim: string, given?: Record<string, unknown>) =>
  openAnew(app, link(sim, given));

/** The panel with the map, once the whole of it is computed */
export async function openMap(app: App) {
  const panel = app.panel("Landkarte der Effekte");
  // An open panel is still open after a reload
  if (!(await panel.isVisible())) await app.openPanel("Landkarte der Effekte");
  const map = panel.getByRole("img", { name: /^Landkarte über / });
  await computed(map);
  return {
    panel,
    map,
    point: panel.getByRole("slider", { name: "Zustand auf der Landkarte" }),
  };
}

/** Until the map keeps still: it fills in rounds, coarse cells first */
async function computed(map: Locator) {
  let before = "";
  await expect
    .poll(
      async () => {
        const now = (await map.screenshot()).toString("base64");
        const same = now === before;
        before = now;
        return same;
      },
      { message: "the whole map is computed", intervals: [400] },
    )
    .toBe(true);
}

export const MAPS = reference<Record<string, unknown>, { rows: string[] }>(
  "pictures-map",
);

export const mapOf = (name: string) =>
  MAPS.cases.find((one) => one.name.startsWith(name))!;

type Region = { kind: string; u0: number; u1: number };
type Place = { regions: Region[]; effect: number };
const PLACES = reference<Record<string, unknown>, Place>(
  "pictures-places",
).cases.filter(({ sim, expected }) => sim && expected.regions);
export const place = (name: string) => {
  const found = PLACES.find((one) => one.name === name);
  if (!found) throw new Error(name);
  return found;
};
