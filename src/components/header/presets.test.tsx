import { expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";

import { Presets } from "./presets";

it.each(["pointer", "keyboard"])(
  "a preset that is ticked sets all parameters when it is chosen again: %s",
  async (by) => {
    // The lamp has been moved while there is no light: the preset stays ticked.
    const app = renderInApp("#sim=mosfet&cut=0.9", () => <Presets class="" />);
    expect(app.presets.present()).toBe("initial");
    await page.getByRole("button", { name: "Voreinstellungen" }).click();
    const ticked = page.getByRole("menuitemradio", {
      name: /^Ausgangszustand/,
    });
    await expect.element(ticked).toHaveFocus();
    if (by === "pointer") await ticked.click();
    else await userEvent.keyboard("{Enter}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    expect(app.settings()).toMatchObject({ cut: 0.5 });
  },
);
