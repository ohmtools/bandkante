import type { Paper } from "./paper";

type Point = [x: number, y: number];

export interface Line {
  colour: string;
  width: number;
  dash: string;
  ways: Point[][];
}

/** The box around what was filled, as [left, top, right, bottom] */
export interface Area {
  colour: string;
  box: [number, number, number, number];
  /** Colours of a gradient at their places */
  stops?: [number, string][];
  ways: Point[][];
}

export interface Text {
  text: string;
  x0: number;
  x1: number;
  y: number;
  font: string;
  colour: string;
  halo?: string;
  baseline?: string;
}

export interface Drawing {
  /** All in the order in which it was drawn */
  all: (
    | ({ kind: "line" } & Line)
    | ({ kind: "area" } & Area)
    | ({ kind: "text" } & Text)
  )[];
  lines: Line[];
  areas: Area[];
  texts: Text[];
}

/** In every font of the recording each character is so wide. */
const CHARACTER = 7;
const PIECES = 24;

interface Gradient {
  stops: [number, string][];
  addColorStop(at: number, colour: string): void;
}

const gradient = (): Gradient => {
  const stops: [number, string][] = [];
  return { stops, addColorStop: (at, colour) => void stops.push([at, colour]) };
};

const between = (from: Point, to: Point, points: (t: number) => Point) => [
  from,
  ...Array.from({ length: PIECES - 1 }, (_, i) => points((i + 1) / PIECES)),
  to,
];

/** A canvas that notes what is drawn on it, in CSS px */
export function recording(width: number, height: number) {
  const all: Drawing["all"] = [];
  let ways: Point[][] = [];
  let ink = {
    fillStyle: "" as string | Gradient,
    strokeStyle: "" as string | Gradient,
    lineWidth: 1,
    dash: "",
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    globalAlpha: 1,
    /** What `translate` and `scale` have made of it: x · by + to */
    page: { by: [1, 1], to: [0, 0] },
  };
  const kept: (typeof ink)[] = [];
  /** Base line of a text whose last part is lowered: what follows on it belongs to it. */
  let lowered: number | null = null;
  let halo: { text: string; colour: string } | null = null;

  const faded = (colour: string) =>
    ink.globalAlpha === 1
      ? colour
      : `${colour} ${Number((100 * ink.globalAlpha).toPrecision(4))} %`;
  const named = (style: string | Gradient) =>
    typeof style === "string" ? faded(style) : "gradient";
  const last = () => ways.at(-1)!;
  const end = () => last().at(-1)!;
  const curveTo = (to: Point, points: (t: number) => Point) =>
    void last().push(...between(end(), to, points).slice(1));

  const onPage = (way: Point[]) =>
    way.map((point) => {
      const { by, to } = ink.page;
      return point.map((at, i) => at * by[i] + to[i]) as Point;
    });

  const noteLine = (ways: Point[][]) => {
    if (ways.length === 0) return;
    all.push({
      kind: "line",
      colour: named(ink.strokeStyle),
      width: ink.lineWidth,
      dash: ink.dash,
      ways: ways.map(onPage),
    });
  };
  const noteArea = (inside: Point[][]) => {
    const ways = inside.map(onPage);
    const points = ways.flat();
    if (points.length === 0) return;
    const [x, y] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const { fillStyle } = ink;
    all.push({
      kind: "area",
      colour: named(fillStyle),
      box: [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)],
      ...(typeof fillStyle !== "string" && { stops: fillStyle.stops }),
      ways,
    });
  };
  const rectangle = (x: number, y: number, w: number, h: number): Point[] => [
    [x, y],
    [x + w, y],
    [x + w, y + h],
    [x, y + h],
    [x, y],
  ];

  const methods = {
    canvas: { width: 0, height: 0, style: {} },
    save: () => void kept.push({ ...ink }),
    restore: () => void (ink = kept.pop()!),
    setTransform: () => {},
    translate: (...by: Point) => {
      const { page } = ink;
      ink.page = {
        ...page,
        to: page.to.map((at, i) => at + by[i] * page.by[i]),
      };
    },
    scale: (...by: Point) => {
      const { page } = ink;
      ink.page = { ...page, by: page.by.map((one, i) => one * by[i]) };
    },
    clearRect: () => {
      all.length = 0;
    },
    setLineDash: (dash: number[]) => void (ink.dash = dash.join(" ")),
    beginPath: () => void (ways = []),
    closePath: () => void last().push([...last()[0]]),
    moveTo: (x: number, y: number) => void ways.push([[x, y]]),
    lineTo: (x: number, y: number) => {
      if (ways.length === 0) ways.push([]);
      last().push([x, y]);
    },
    quadraticCurveTo: (ax: number, ay: number, x: number, y: number) => {
      const [x0, y0] = end();
      curveTo([x, y], (t) => [
        (1 - t) ** 2 * x0 + 2 * t * (1 - t) * ax + t ** 2 * x,
        (1 - t) ** 2 * y0 + 2 * t * (1 - t) * ay + t ** 2 * y,
      ]);
    },
    bezierCurveTo: (
      ...at: [number, number, number, number, number, number]
    ) => {
      const [ax, ay, bx, by, x, y] = at;
      const [x0, y0] = end();
      const mixed = (t: number, a: number, b: number, c: number, d: number) =>
        (1 - t) ** 3 * a +
        3 * t * (1 - t) ** 2 * b +
        3 * t ** 2 * (1 - t) * c +
        t ** 3 * d;
      curveTo([x, y], (t) => [
        mixed(t, x0, ax, bx, x),
        mixed(t, y0, ay, by, y),
      ]);
    },
    arc: (x: number, y: number, r: number, from: number, to: number) => {
      const at = (angle: number): Point => [
        x + r * Math.cos(angle),
        y + r * Math.sin(angle),
      ];
      const points = Array.from({ length: PIECES + 1 }, (_, i) =>
        at(from + (i / PIECES) * (to - from)),
      );
      if (ways.length === 0) ways.push(points);
      else last().push(...points);
    },
    rect: (x: number, y: number, w: number, h: number) =>
      void ways.push(rectangle(x, y, w, h)),
    roundRect: (x: number, y: number, w: number, h: number) =>
      void ways.push(rectangle(x, y, w, h)),
    clip: () => {},
    stroke: () => noteLine(ways.map((way) => [...way])),
    fill: () => noteArea(ways.map((way) => [...way])),
    fillRect: (x: number, y: number, w: number, h: number) =>
      noteArea([rectangle(x, y, w, h)]),
    strokeRect: (x: number, y: number, w: number, h: number) =>
      noteLine([rectangle(x, y, w, h)]),
    createLinearGradient: gradient,
    createRadialGradient: gradient,
    measureText: (text: string) => ({ width: CHARACTER * text.length }),
    strokeText: (text: string) =>
      void (halo = { text, colour: named(ink.strokeStyle) }),
    fillText: (text: string, x: number, y: number) => {
      const size = Number(/([\d.]+)px/.exec(ink.font)![1]);
      const family = /KaTeX/.test(ink.font)
        ? "symbol"
        : /Mono/.test(ink.font)
          ? "mono"
          : "sans";
      const width = CHARACTER * text.length;
      const before = all.at(-1);
      const isNext = before?.kind === "text" && Math.abs(x - before.x1) <= 1.5;
      if (isNext && y > before.y && y - before.y <= 5) {
        before.text += `_${text}`;
        before.x1 = x + width;
        lowered = before.y;
        return;
      }
      if (isNext && lowered === y) {
        before.text += text;
        before.x1 = x + width;
        return;
      }
      lowered = null;
      all.push({
        kind: "text",
        text,
        x0: x,
        x1: x + width,
        y,
        font: `${size} ${family}`,
        colour: named(ink.fillStyle),
        ...(halo && { halo: halo.colour }),
        ...(ink.textBaseline !== "alphabetic" && {
          baseline: ink.textBaseline,
        }),
      });
      halo = null;
    },
  };

  const context = new Proxy(methods, {
    get: (methods, key) =>
      Reflect.get(key in methods ? methods : ink, key) as unknown,
    set: (_, key, value) => Reflect.set(ink, key, value),
  }) as unknown as CanvasRenderingContext2D;

  const paper: Paper = {
    context,
    width,
    height,
    density: 1,
    ink: (token, opacity = 1) =>
      opacity === 1
        ? token
        : `${token} ${Number((100 * opacity).toPrecision(4))} %`,
  };
  const ofKind = <K extends Drawing["all"][number]["kind"]>(kind: K) =>
    all.filter(
      (one): one is Extract<Drawing["all"][number], { kind: K }> =>
        one.kind === kind,
    );
  return {
    paper,
    drawn: (): Drawing => ({
      all,
      lines: ofKind("line"),
      areas: ofKind("area"),
      texts: ofKind("text"),
    }),
  };
}

/** Pairs of texts of which one lies on the other, or that leave the picture */
export function clashes(texts: readonly Text[], width: number, height: number) {
  const heightOf = ({ font }: Text) => 0.75 * Number.parseInt(font);
  const middle = (text: Text) =>
    text.baseline ? text.y : text.y - heightOf(text) / 2;
  const found = texts
    .filter(
      (one) =>
        one.x0 < -0.5 ||
        one.x1 > width + 0.5 ||
        middle(one) < 4 ||
        one.y > height,
    )
    .map(({ text }) => `${text} leaves the picture`);
  for (const [i, a] of texts.entries())
    for (const b of texts.slice(i + 1))
      if (
        Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0) > 1 &&
        Math.abs(middle(a) - middle(b)) < Math.min(heightOf(a), heightOf(b))
      )
        found.push(`${a.text} on ${b.text}`);
  return found;
}
