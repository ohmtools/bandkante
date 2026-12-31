import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { settingsWith } from "~/lib/parameters";
import { now } from "~/state/testing";

import { framesByHand } from "../../../test/frames";
import { ParameterField } from "./parameter";
import { SimulationContext } from "./simulation";

const frames = framesByHand();

test("Esc in a field that opened while a step glides leaves the setting of the step", async () => {
  const app = renderInApp("#sim=junction&T=350", () => (
    <SimulationContext value="junction">
      <ParameterField parameter="T" />
    </SimulationContext>
  ));
  now(app.guide.next);
  now(() => frames.run(1000));
  now(() => frames.run(1350));
  const goal = settingsWith("junction", app.guide.step().set);
  expect(app.settings()).not.toEqual(goal);
  const button = page.getByRole("button", { name: /^Temperatur: / });
  now(() => (button.element() as HTMLElement).click());
  await expect.element(page.getByRole("textbox")).toHaveValue("300");
  await userEvent.keyboard("400");
  expect(app.settings()).toMatchObject({ T: 400 });
  await userEvent.keyboard("{Escape}");
  expect(app.settings()).toEqual(goal);
});
