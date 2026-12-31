import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { AppShell } from "~/components/ohmtools/app-shell";
import { Settings } from "~/components/settings/settings";
import { renderInApp } from "~/components/testing";

import { HeaderActions } from "./header-actions";

beforeEach(() => page.viewport(1440, 900));

const status = () => page.getByRole("button", { name: "Konstanten geändert" });

/** Opens the settings from the note in the header, does something there and closes them */
async function visitConstants(then: () => Promise<void>) {
  renderInApp("#sim=junction&c.Wg_Si=1.1", () => (
    <AppShell
      locale="de"
      title="Bandkante"
      brand={undefined}
      actions={<HeaderActions />}
    >
      <Settings />
    </AppShell>
  ));
  (status().element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  const dialog = page.getByRole("dialog", { name: "Einstellungen" });
  await expect
    .element(dialog.getByRole("group", { name: "Bandlücke", exact: true }))
    .toHaveFocus();
  await then();
  await userEvent.keyboard("{Escape}");
  await expect.element(dialog).not.toBeInTheDocument();
}

test("the settings give the focus back to the note on changed constants", async () => {
  await visitConstants(async () => {});
  await expect.element(status()).toHaveFocus();
});

test.fails(
  "the focus stays in the header when the note has gone with the last changed constant",
  async () => {
    await visitConstants(async () => {
      const back = page.getByRole("button", { name: /^Zurück zum Standard/ });
      (back.element() as HTMLElement).focus();
      await userEvent.keyboard("{Enter}");
      await expect.element(status()).not.toBeInTheDocument();
    });
    await expect
      .poll(() => document.activeElement?.closest("header"))
      .not.toBeNull();
  },
);
