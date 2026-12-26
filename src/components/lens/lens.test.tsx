import { cleanup } from "@solidjs/testing-library";
import { afterEach, expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { Lens } from "./lens";
import { setPointed } from "./pointed";

const shown = (hash: string, { width = 900, height = 290 } = {}) =>
  renderInApp(hash, () => (
    <div style={{ width: `${width}px`, height: `${height}px` }}>
      <Lens />
    </div>
  ));

const values = (text = /^n = /) => page.getByText(text);
afterEach(() => void setPointed(null));

test("reads off under the mouse, then at the read head again", async () => {
  const app = shown("#sim=junction");
  await expect.element(values()).not.toBeInTheDocument();
  now(() => app.setReadHead(0.9));
  await expect.element(values(/^n = 4,5·10¹⁴ cm⁻³/)).toBeVisible();
  now(() => setPointed(0.1));
  await expect.element(values(/p = 10¹⁸ cm⁻³/)).toBeVisible();
  now(() => setPointed(null));
  await expect.element(values(/^n = 4,5·10¹⁴ cm⁻³/)).toBeVisible();
});

test("the values stand beside their place, on the side with more room", async () => {
  const app = shown("#sim=junction");
  const rectOf = (part: string) =>
    document.querySelector(part)!.getBoundingClientRect();
  const lens = rectOf(".lens");
  for (const u of [0.05, 0.45, 0.55, 0.95]) {
    now(() => app.setReadHead(u));
    const { left, right } = rectOf(".lens-read-off");
    const at = lens.left + u * lens.width;
    if (u < 0.5) expect(left - at).toBeCloseTo(8, -0.5);
    else expect(at - right).toBeCloseTo(8, -0.5);
    expect(left).toBeGreaterThanOrEqual(lens.left);
    expect(right).toBeLessThanOrEqual(lens.right);
  }
});

/** The hashes whose values are the longest */
const NARROW = [
  "#sim=bipolar&type=pnp&lens=field",
  "#sim=crystal&light=0.5&U=20&lens=densities",
  "#sim=junction&U=0.6&lens=bands",
];
const NEAR_THE_MIDDLE = [0.02, 0.3, 0.49, 0.5, 0.51, 0.7, 0.98];

test("on a phone every value is whole in its box, also over the line of the read head", () => {
  for (const hash of NARROW) {
    const app = shown(hash, { width: 328, height: 200 });
    for (const u of NEAR_THE_MIDDLE) {
      now(() => app.setReadHead(u));
      const box = document.querySelector(".lens-read-off")!;
      const [around, lens] = [box, box.closest(".lens")!].map((one) =>
        one.getBoundingClientRect(),
      );
      for (const value of box.querySelectorAll(".whitespace-nowrap")) {
        const { left, right } = value.getBoundingClientRect();
        const where = `${hash} at ${u}: ${value.textContent}`;
        expect(left, where).toBeGreaterThanOrEqual(around.left);
        expect(right, where).toBeLessThanOrEqual(around.right);
      }
      expect(around.left).toBeGreaterThanOrEqual(lens.left);
      expect(around.right).toBeLessThanOrEqual(lens.right);
    }
    cleanup();
  }
});

test("on a phone no line of values begins with the dot between two of them", () => {
  for (const hash of NARROW) {
    const app = shown(hash, { width: 328, height: 200 });
    for (const u of NEAR_THE_MIDDLE) {
      now(() => app.setReadHead(u));
      const box = document.querySelector(".lens-read-off")!;
      const { left } = box.getBoundingClientRect();
      const words = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
      let dots = 0;
      while (words.nextNode()) {
        const at = words.currentNode.textContent!.indexOf(" ·");
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(words.currentNode, at + 1);
        range.setEnd(words.currentNode, at + 2);
        expect(range.getBoundingClientRect().left - left).toBeGreaterThan(40);
        dots++;
      }
      expect(dots).toBeGreaterThan(1);
    }
    cleanup();
  }
});

test("the MOSFET always tells what is at the cut, below the picture", async () => {
  shown("#sim=mosfet");
  const read = page.getByText(/^ψs = 1,15 V · n = /);
  await expect.element(read).toBeVisible();
  const picture = page.getByRole("img").element().getBoundingClientRect();
  expect(read.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
    picture.bottom - 1,
  );
});

test("a dot stands for so many carriers, a low lens has only its picture", async () => {
  const app = shown("#sim=crystal&lens=densities");
  const electrons = page.getByText(/^1 Punkt ≙ .* Elektronen\/cm³$/);
  await expect.element(electrons).toBeVisible();
  const box = document.querySelector<HTMLElement>(".lens")!.parentElement!;
  // On the picture it would hide the diffusion lengths.
  for (const width of [340, 530, 900]) {
    box.style.width = `${width}px`;
    const picture = page.getByRole("img").element().getBoundingClientRect();
    const { top } = electrons.element().getBoundingClientRect();
    expect(top, `${width} px`).toBeGreaterThanOrEqual(picture.bottom - 1);
  }
  box.style.height = "110px";
  await expect.element(electrons).not.toBeVisible();
  box.style.height = "290px";
  await expect.element(electrons).toBeVisible();
  now(() => app.change({ material: "SiO2" }));
  await expect.element(electrons).not.toBeInTheDocument();
});
