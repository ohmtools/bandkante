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
  box.style.height = "110px";
  await expect.element(electrons).not.toBeVisible();
  box.style.height = "290px";
  await expect.element(electrons).toBeVisible();
  now(() => app.change({ material: "SiO2" }));
  await expect.element(electrons).not.toBeInTheDocument();
});
