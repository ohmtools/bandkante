import { beforeEach, expect, test } from "vitest";
import { page } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { Wires } from "./wires";

beforeEach(() => page.viewport(1100, 900));

/** On a grid with the rows of the bench */
const shown = (hash: string) =>
  renderInApp(hash, () => (
    <div
      style={{
        display: "grid",
        height: "700px",
        "--sources": "72px",
        "grid-template": `"head" 72px "device" 1fr "between" 200px "sources" 84px / [a] 0 [b] 1fr [head-start sources-start c] 1000px`,
      }}
    >
      <Wires />
    </div>
  ));

const lines = () => [...document.querySelectorAll(".wires polyline")];
const dots = () =>
  lines()
    .filter((line) => line.hasAttribute("stroke-dasharray"))
    .map((line) => Number(line.getAttribute("stroke-dashoffset")));

test("dots run only where a current flows", async () => {
  const app = shown("#sim=junction");
  await expect.poll(lines).toHaveLength(2);
  expect(dots()).toEqual([]);
  now(() => app.change({ U: 0.6 }));
  await expect.poll(dots).toHaveLength(2);
  now(() => app.setSimulation("mosfet"));
  await expect.poll(() => lines().length - dots().length).toBe(6);
});

test("steps back bring the dots back, another current takes them over where they are", async () => {
  const app = shown("#sim=junction&U=0.6");
  await expect.poll(dots).toHaveLength(2);
  now(app.clock.toggle);
  const before = dots();
  for (let i = 0; i < 4; i++) now(() => app.clock.step(1));
  expect(dots()[0]).not.toBeCloseTo(before[0], 3);
  for (let i = 0; i < 4; i++) now(() => app.clock.step(-1));
  expect(dots()[0]).toBeCloseTo(before[0], 6);
  for (let i = 0; i < 4; i++) now(() => app.clock.step(1));
  const there = dots();
  now(() => app.change({ U: 0.5 }));
  expect(dots()[0]).toBeCloseTo(there[0], 6);
});
