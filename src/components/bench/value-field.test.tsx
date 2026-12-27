import { flush } from "solid-js";
import { beforeEach, expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import type { Values } from "~/lib/parameters";
import type { AppState } from "~/state/app";

import { Control } from "./control";
import { SimulationContext } from "./simulation";
import { TimeControls } from "./time-controls";
import { Tiles } from "./tiles";

beforeEach(() => page.viewport(1440, 900));

const renderVoltage = (hash = "#sim=junction&U=0.3") =>
  renderInApp(hash, () => (
    <SimulationContext value="junction">
      <div style={{ width: "300px", padding: "100px" }}>
        <Control parameter="U" />
      </div>
    </SimulationContext>
  ));
const U = (app: AppState) => (app.settings() as Values).U;
const button = () => page.getByRole("button", { name: /^Spannung: / });
const field = () => page.getByRole("textbox", { name: "Spannung" });

test("a value opens as a field with its number selected and its range below, and counts while one types", async () => {
  const app = renderVoltage();
  await userEvent.click(button());
  await expect.element(field()).toHaveFocus();
  expect(field().element()).toHaveValue("0,3");
  expect(getSelection()!.toString()).toBe("0,3");
  await expect
    .element(field())
    .toHaveAccessibleDescription("Bereich −16,0 V bis 1,00 V");
  await userEvent.keyboard("0,4");
  expect(U(app)).toBe(0.4);
  await userEvent.keyboard("5{Enter}");
  expect(U(app)).toBe(0.45);
  await expect.element(button()).toHaveFocus();
  await expect
    .element(button())
    .toHaveAccessibleName("Spannung: 450 mV, Wert eingeben");
});

test("a mistake brings the value from before back once; then it belongs to the slider", async () => {
  const app = renderVoltage();
  await userEvent.click(button());
  await userEvent.keyboard("0,4");
  await userEvent.keyboard("x");
  expect(U(app)).toBe(0.3);
  expect(field().element()).toHaveAttribute("aria-invalid", "true");
  await expect
    .element(field())
    .toHaveAccessibleDescription(/Keine lesbare Zahl/);
  await userEvent.fill(field(), "7");
  await expect
    .element(field())
    .toHaveAccessibleDescription(/Bereich −16,0 V bis 1,00 V .+/);
  app.change({ U: 0.6 });
  await userEvent.keyboard("7");
  expect(U(app)).toBe(0.6);
  await userEvent.keyboard("{Escape}");
  expect(U(app)).toBe(0.6);
});

test("Esc takes back what was typed, a click elsewhere keeps it", async () => {
  const app = renderVoltage();
  await userEvent.click(button());
  await userEvent.keyboard("0,5{Escape}");
  expect(U(app)).toBe(0.3);
  await expect.element(button()).toHaveFocus();
  await userEvent.click(button());
  await userEvent.keyboard("0,5");
  await userEvent.click(document.body);
  await expect.element(field()).not.toBeInTheDocument();
  expect(U(app)).toBe(0.5);
});

test("the Enter that closes the field does not open it again", async () => {
  renderVoltage();
  await userEvent.click(button());
  await userEvent.keyboard("0,5{Enter}");
  const held = new KeyboardEvent("keydown", {
    key: "Enter",
    repeat: true,
    bubbles: true,
    cancelable: true,
  });
  button().element().dispatchEvent(held);
  expect(held.defaultPrevented).toBe(true);
});

test.each([{ isComposing: true }, { keyCode: 229 }])(
  "the Enter and the Esc that end what an input method composes leave the field open: %o",
  async (composing) => {
    const app = renderVoltage();
    await userEvent.click(button());
    await userEvent.keyboard("0,5");
    for (const key of ["Enter", "Escape"])
      field()
        .element()
        .dispatchEvent(
          new KeyboardEvent("keydown", { key, bubbles: true, ...composing }),
        );
    flush();
    await expect.element(field()).toHaveValue("0,5");
    expect(U(app)).toBe(0.5);
  },
);

test("what is wrong with the typed value is spoken", async () => {
  renderVoltage();
  await userEvent.click(button());
  await userEvent.keyboard("x");
  await expect
    .element(page.getByRole("alert").filter({ hasText: /^Keine lesbare Zahl/ }))
    .toBeVisible();
});

test("a press on the slider closes the field and sets the value", async () => {
  const app = renderVoltage();
  await userEvent.click(button());
  await userEvent.keyboard("0,5");
  await userEvent.click(page.getByRole("slider"), {
    position: { x: 8, y: 14 },
  });
  await expect.element(field()).not.toBeInTheDocument();
  expect(U(app)).toBe(-16);
});

test("Esc in a field leaves the popup around it open", async () => {
  renderInApp("#sim=junction", () => (
    <SimulationContext value="junction">
      <Tiles />
    </SimulationContext>
  ));
  await userEvent.click(page.getByRole("button", { name: /Lebensdauer/ }));
  const popup = page.getByRole("dialog", { name: "Rekombinationszentren" });
  await expect.element(popup).toBeVisible();
  await userEvent.click(popup.getByRole("button", { name: /Wert eingeben$/ }));
  await userEvent.keyboard("5{Escape}");
  await expect.element(popup).toBeVisible();
  await expect.element(popup.getByRole("textbox")).not.toBeInTheDocument();
  await userEvent.keyboard("{Escape}");
  await expect.element(popup).not.toBeInTheDocument();
});

test("a typed ratio of the slow motion switches the automatic off, and Esc on again", async () => {
  const app = renderInApp("#sim=junction", () => <TimeControls />);
  await userEvent.click(
    page.getByRole("button", { name: /^Geschwindigkeit: / }),
  );
  const auto = page.getByRole("switch", { name: /^Automatisch anpassen/ });
  await expect.element(auto).toBeChecked();
  const before = app.tempo.now();
  await userEvent.click(page.getByRole("button", { name: /^Zeitlupe: / }));
  await userEvent.keyboard("3M");
  expect(app.tempo.now()).toMatchObject({ slow: 3e6, auto: false });
  await expect.element(auto).not.toBeChecked();
  await userEvent.keyboard("{Escape}");
  expect(app.tempo.now()).toEqual(before);
  await userEvent.click(auto);
  expect(app.tempo.now().auto).toBe(false);
});

test("Tab that is held goes on past the values", async () => {
  renderInApp("#sim=junction", () => (
    <SimulationContext value="junction">
      <Control parameter="T" />
      <Control parameter="U" />
    </SimulationContext>
  ));
  const first = page.getByRole("button", { name: /^Temperatur: / });
  (first.element() as HTMLElement).focus();
  // Its slider, the next value, its slider
  await userEvent.keyboard("{Tab>3}{/Tab}");
  await expect
    .element(page.getByRole("slider", { name: "Spannung" }))
    .toHaveFocus();
});
