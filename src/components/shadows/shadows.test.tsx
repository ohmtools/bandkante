import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { toast } from "~/lib/ohmtools/toasts";
import { now } from "~/state/testing";

import { Shadows } from "./shadows";

vi.mock(import("~/lib/ohmtools/toasts"), { spy: true });
beforeEach(() => page.viewport(1440, 900));

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const list = () => page.getByRole("dialog", { name: "Schatten verwalten" });

test("greyed out it still takes a press, and says why", async () => {
  // Shown without the app around it, it would warn, sometimes only in the next test.
  vi.mocked(toast).mockReturnValue("");
  renderInApp("", () => <Shadows />);
  await userEvent.click(button("Schatten"));
  await expect.element(button("Schatten")).toHaveAttribute("aria-disabled");
  await userEvent.click(button("Schatten"), { force: true });
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    "Einen Schatten mit diesen Einstellungen gibt es schon.",
    expect.anything(),
  );
});

test("the list stays open, with the focus, while one deletes and recolours", async () => {
  const app = renderInApp("", () => <Shadows />);
  now(app.shadows.freeze);
  now(() => app.change({ U: 0.45 }));
  now(app.shadows.freeze);
  await userEvent.click(button("Schatten verwalten"));
  await expect.element(list().getByText("wie jetzt")).toBeVisible();
  await userEvent.click(list().getByRole("button", { name: /Türkis/ }));
  await userEvent.click(
    list().getByRole("button", { name: "Orange", exact: true }),
  );
  expect(app.shadows.list().map(({ color }) => color)).toEqual([
    "grey",
    "orange",
  ]);
  for (const name of ["Schatten löschen", "Schatten löschen"]) {
    (
      list().getByRole("button", { name }).first().element() as HTMLElement
    ).focus();
    await userEvent.keyboard("{Enter}");
  }
  await expect.element(list().getByText(/^Noch kein Schatten/)).toBeVisible();
  expect(list().element().contains(document.activeElement)).toBe(true);
});
