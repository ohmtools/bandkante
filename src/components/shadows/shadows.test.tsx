import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { toast } from "~/lib/ohmtools/toasts";
import { now } from "~/state/testing";

import { Shadows } from "./shadows";

vi.mock(import("~/lib/ohmtools/toasts"), { spy: true });
beforeEach(async () => {
  // Shown without the app around it, it would warn, sometimes only in the next test.
  vi.mocked(toast).mockReturnValue("");
  await page.viewport(1440, 900);
});

const button = (name: string | RegExp) =>
  page.getByRole("button", { name, exact: true });
const list = () => page.getByRole("dialog", { name: "Schatten verwalten" });

test("greyed out it still takes a press, and says why", async () => {
  renderInApp("", () => <Shadows />);
  await userEvent.click(button("Schatten"));
  await expect.element(button("Schatten")).toHaveAttribute("aria-disabled");
  await userEvent.click(button("Schatten"), { force: true });
  expect(toast).toHaveBeenCalledExactlyOnceWith(
    "Einen Schatten mit diesen Einstellungen gibt es schon.",
    expect.anything(),
  );
});

test("with six the tooltip says how many there can be, as the message does", async () => {
  const app = renderInApp("", () => <Shadows />);
  for (const U of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
    now(() => app.change({ U }));
    now(app.shadows.freeze);
  }
  now(() => app.change({ U: 0 }));
  await userEvent.hover(button("Schatten"));
  await expect
    .element(page.getByRole("tooltip"))
    .toHaveTextContent("Höchstens 6 Schatten. Lösche zuerst einen alten.");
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
