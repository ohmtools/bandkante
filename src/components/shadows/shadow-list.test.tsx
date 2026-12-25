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
