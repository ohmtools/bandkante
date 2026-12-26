import { afterEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import type { Values } from "~/lib/parameters";

import { Control } from "./control";
import { SimulationContext } from "./simulation";

afterEach(() => vi.restoreAllMocks());

test("a field closes with its value when the window loses the focus, and the value has it when one comes back", async () => {
  const app = renderInApp("#sim=junction&U=0.3", () => (
    <SimulationContext value="junction">
      <Control parameter="U" />
    </SimulationContext>
  ));
  await userEvent.click(page.getByRole("button", { name: /^Spannung: / }));
  await userEvent.keyboard("0,4");
  const field = page.getByRole("textbox", { name: "Spannung" });
  vi.spyOn(document, "hasFocus").mockReturnValue(false);
  // Without the focus of the window the element keeps it, but hears a blur.
  field.element().dispatchEvent(new FocusEvent("blur"));
  await expect.element(field).not.toBeInTheDocument();
  await expect
    .element(page.getByRole("button", { name: /^Spannung: 400 mV/ }))
    .toHaveFocus();
  expect((app.settings() as Values).U).toBe(0.4);
});
