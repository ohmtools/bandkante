import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { WORDS } from "~/lib/ohmtools/words";
import { WordsContext } from "~/lib/ohmtools/words-context";
import { now } from "~/state/testing";

import GuideCard from "./guide-card";

beforeEach(() => page.viewport(1000, 700));

function shown() {
  const app = renderInApp("#sim=crystal", () => (
    <WordsContext value={() => WORDS.de}>
      <GuideCard onClosed={() => {}} />
    </WordsContext>
  ));
  now(() => app.panels.show("guide", { still: true }));
  return app;
}
const card = () => page.getByRole("region", { name: "Anleitung" });

test("the focus stays in the card where a step takes away what had it", async () => {
  const app = shown();
  const slider = page.getByRole("slider", { name: "Atomabstand" });
  slider.element().focus();
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  expect(app.guide.index()).toBe(1);
  await expect.element(slider).not.toBeInTheDocument();
  await expect
    .poll(() => card().element().contains(document.activeElement))
    .toBe(true);
});

test("the focus stays where it is on what the next step has, too", async () => {
  const app = shown();
  const next = page.getByRole("button", { name: "Weiter" });
  next.element().focus();
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  expect(app.guide.index()).toBe(1);
  expect(document.activeElement).toBe(next.element());
});

test("the focus stays in the card where the next step has no chart to show", async () => {
  const app = shown();
  now(app.guide.next);
  const showChart = page.getByRole("button", { name: "Diagramm zeigen" });
  showChart.element().focus();
  await userEvent.keyboard("{Alt>}{ArrowRight}{/Alt}");
  await expect.element(showChart).not.toBeInTheDocument();
  await expect
    .poll(() => card().element().contains(document.activeElement))
    .toBe(true);
});
