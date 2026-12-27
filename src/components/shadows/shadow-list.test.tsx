import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import ShadowList from "./shadow-list";

test("a shadow that is applied greys out its button, which keeps the focus", async () => {
  const app = renderInApp("#sim=junction&U=0.45", () => <ShadowList />);
  now(app.shadows.freeze);
  now(() => app.change({ U: 0 }));
  const apply = page.getByRole("button", { name: "Einstellungen anwenden" });
  (apply.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  expect(app.settings()).toMatchObject({ U: 0.45 });
  await expect.element(apply).toHaveAttribute("aria-disabled", "true");
  await expect.element(apply).toHaveFocus();
});

test("a double press deletes one shadow, not the next one, too", async () => {
  const app = renderInApp("#sim=junction&U=0.45", () => <ShadowList />);
  for (const U of [0, 0.1, 0.2]) {
    now(() => app.change({ U }));
    now(app.shadows.freeze);
  }
  const remove = page.getByRole("button", { name: "Schatten löschen" });
  await userEvent.dblClick(remove.first());
  expect(app.shadows.list()).toHaveLength(2);
  (remove.first().element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  expect(app.shadows.list()).toHaveLength(1);
});

test("without a shadow the list has the button that freezes one", async () => {
  const app = renderInApp("#sim=junction&U=0.45", () => <ShadowList />);
  await expect.element(page.getByText(/^Noch kein Schatten/)).toBeVisible();
  await page.getByRole("button", { name: /Schatten/ }).click({ timeout: 2000 });
  expect(app.shadows.list()).toHaveLength(1);
});
