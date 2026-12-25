import { render } from "@solidjs/testing-library";
import { createSignal } from "solid-js";
import { afterEach, expect, test, vi } from "vitest";

import type { Paper } from "./paper";
import { Picture } from "./picture";

afterEach(() => vi.unstubAllGlobals());

function shown() {
  const papers: Paper[] = [];
  const [value, setValue] = createSignal(1);
  const { container } = render(() => (
    <div style={{ position: "relative", width: "300px", height: "101px" }}>
      <Picture
        label="Picture"
        shows={value()}
        draw={(paper) => void papers.push(paper)}
      />
    </div>
  ));
  const canvas = container.querySelector("canvas")!;
  return { canvas, papers, setValue, box: container.firstElementChild! };
}

test("has one pixel for each of the screen and is drawn anew only when something changes", async () => {
  const { canvas, papers, setValue, box } = shown();
  await expect.poll(() => papers.length).toBeGreaterThan(0);
  await document.fonts.ready;
  const before = papers.length;
  expect(canvas.width).toBe(Math.round(300 * devicePixelRatio));
  setValue(2);
  await expect.poll(() => papers.length).toBeGreaterThan(before);
  (box as HTMLElement).style.width = "200px";
  await expect.poll(() => papers.at(-1)!.width).toBe(200);
  expect(canvas.width).toBe(Math.round(200 * devicePixelRatio));
});

test("a change of the pixel ratio alone draws it anew with as many pixels as that wants", async () => {
  const listeners = new Set<() => void>();
  const { matchMedia } = window;
  vi.stubGlobal("matchMedia", (query: string) => {
    const list = matchMedia.call(window, query);
    if (query.includes("dppx"))
      list.addEventListener = (_: string, listener: unknown) =>
        void listeners.add(listener as () => void);
    return list;
  });
  const { canvas, papers } = shown();
  await expect.poll(() => papers.length).toBeGreaterThan(0);
  vi.stubGlobal("devicePixelRatio", 2.625);
  for (const listener of listeners) listener();
  await expect.poll(() => canvas.width).toBe(Math.round(300 * 2.625));
  expect(canvas.height).toBe(Math.round(101 * 2.625));
  expect(papers.at(-1)!.density).toBe(2.625);
});
