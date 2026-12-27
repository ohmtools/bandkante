import { createSignal, Show } from "solid-js";
import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import ConstantsSection from "./constants-section";

const gap = () => page.getByRole("group", { name: "Bandlücke", exact: true });
const field = () => gap().getByRole("textbox");

test("the way to a constant opens its group and its material, and is gone once", async () => {
  const [isOpen, setOpen] = createSignal(true);
  const app = renderInApp("", () => (
    <Show when={isOpen()}>
      <ConstantsSection />
    </Show>
  ));
  now(() => app.dialog.showConstant("Wg_GaAs"));
  await expect.element(gap()).toHaveFocus();
  await expect.element(field()).toHaveValue("1,43");
  now(() => setOpen(false));
  now(() => setOpen(true));
  await expect
    .element(page.getByRole("button", { name: "Material", exact: true }))
    .toHaveAttribute("aria-expanded", "false");
});

test("what is typed counts at once; what is none brings back the value from before, once", async () => {
  const app = renderInApp("", () => <ConstantsSection />);
  await userEvent.click(page.getByRole("button", { name: "Material" }));
  await userEvent.fill(field(), "1,15");
  expect(app.constants.changed()).toEqual({ Wg_Si: 1.15 });
  await userEvent.type(field(), "x");
  expect(app.constants.changed()).toEqual({});
  await expect
    .element(field())
    .toHaveAccessibleDescription(/^Keine lesbare Zahl/);
  now(() => app.constants.set("Wg_Si", 1.2));
  await userEvent.type(field(), "x");
  expect(app.constants.changed()).toEqual({ Wg_Si: 1.2 });
  await userEvent.tab();
  await expect.element(field()).toHaveValue("1,2");
  await expect.element(field()).not.toHaveAttribute("aria-invalid");
});

test("a prefix takes the place of that of the unit, until the field is left", async () => {
  renderInApp("", () => <ConstantsSection />);
  await userEvent.click(
    page.getByRole("button", { name: "Bipolartransistor" }),
  );
  const row = page.getByRole("group", {
    name: /^Temperaturgang der Stromverst/,
  });
  await userEvent.fill(row.getByRole("textbox"), "20m");
  await expect.element(row.getByText("eV", { exact: true })).toBeVisible();
  await userEvent.tab();
  await expect.element(row.getByRole("textbox")).toHaveValue("20");
  await expect.element(row.getByText("meV", { exact: true })).toBeVisible();
});

test("a pair of mobilities in the wrong order is warned of at both, until their group closes", async () => {
  const app = renderInApp("", () => <ConstantsSection />);
  const group = page.getByRole("button", { name: /^Material/ });
  await userEvent.click(group);
  const warnings = page.getByText(/^μ_?min liegt nicht unter μ_?max/);
  expect(warnings.elements()).toHaveLength(0);
  now(() => app.constants.set("muMinN_Si", 300));
  now(() => app.constants.set("muMaxN_Si", 300));
  await expect.poll(() => warnings.elements().length).toBe(2);
  await userEvent.click(group);
  await expect.element(group).toHaveAttribute("aria-expanded", "false");
  expect(warnings.elements()).toHaveLength(0);
});

test("what is wrong with a typed constant, and what speaks against it, is spoken", async () => {
  renderInApp("", () => <ConstantsSection />);
  await userEvent.click(page.getByRole("button", { name: "Material" }));
  await userEvent.fill(field(), "x");
  await expect
    .element(page.getByRole("alert").filter({ hasText: /^Keine lesbare Zahl/ }))
    .toBeVisible();
  await userEvent.fill(field(), "9");
  await expect
    .element(page.getByRole("alert").filter({ hasText: /^Außerhalb/ }))
    .toBeVisible();
});

test("the menu of the materials says whose values it shows", async () => {
  renderInApp("", () => <ConstantsSection />);
  await userEvent.click(page.getByRole("button", { name: "Material" }));
  await userEvent.click(page.getByRole("button", { name: "Werte für Si" }));
  await userEvent.click(page.getByRole("menuitemradio", { name: "GaAs" }));
  await expect
    .element(page.getByRole("button", { name: "Werte für GaAs" }))
    .toBeVisible();
});
