import { createSignal } from "solid-js";
import { beforeEach, expect, onTestFinished, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { Computed, Subscripted, Tex } from ".";

beforeEach(() => page.viewport(1440, 900));

const width = () => page.getByRole("button", { name: /Weite der RLZ/ });
const formula = () =>
  page.getByRole("dialog", { name: "Formel zu Weite der RLZ" });

test("a value says its name and its number, with its own symbol, too, and never an underscore", async () => {
  renderInApp("#sim=bipolar", () => (
    <>
      <Computed quantity="B" />
      <Computed quantity="wB" hasSymbol />
      <Subscripted text="U_CE = 5 V" />
    </>
  ));
  const gain = page.getByRole("button", { name: /^Stromverstärkung: \d+$/ });
  await expect.element(gain).toBeVisible();
  expect(gain.element().textContent).toMatch(/^\d+$/);
  await expect
    .element(
      page.getByRole("button", { name: /^wB = .* nm, Neutrale Basisweite$/ }),
    )
    .toBeVisible();
  expect(document.body.textContent).toContain("UCE = 5\u00a0V");
});

test("another text in the same place has its own indices", async () => {
  const [text, setText] = createSignal("W_F links");
  renderInApp("", () => <Subscripted text={text()} />);
  const lowered = () =>
    [...document.querySelectorAll("sub")].map((one) => one.textContent);
  expect(lowered()).toEqual(["F"]);
  now(() => setText("U_BE und I_C"));
  expect(document.body.textContent).toContain("UBE und IC");
  expect(lowered()).toEqual(["BE", "C"]);
});

test("a number and its unit stay on one line, however narrow the text is", () => {
  const [width, setWidth] = createSignal(300);
  renderInApp("", () => (
    <p style={{ width: `${width()}px` }}>
      <Subscripted text="r′_d = 9,06 Ω·cm² im Vergleich zu U/I = 145 Ω·cm² bei 300 K" />
    </p>
  ));
  const words = document.createTreeWalker(
    document.querySelector("p")!,
    NodeFilter.SHOW_TEXT,
  );
  const last = () => words.currentNode as Text;
  while (words.nextNode());
  for (let px = 120; px < 420; px += 5) {
    now(() => setWidth(px));
    for (const value of ["9,06 Ω", "145 Ω", "300 K"]) {
      const at = last().data.replaceAll("\u00a0", " ").indexOf(value);
      const range = document.createRange();
      range.setStart(last(), at);
      range.setEnd(last(), at + value.length);
      expect(range.getClientRects(), `${value} at ${px} px`).toHaveLength(1);
    }
  }
});

test("a line may break between a number and a word that is no unit", () => {
  renderInApp("", () => (
    <Subscripted text="Zwischen 5 und 6 V, bei 3 Schritten: 4 mal 10⁻³ cm/s, 5 %, 2 As/cm³" />
  ));
  expect(document.body.textContent).toContain(
    "Zwischen 5 und 6\u00a0V, bei 3 Schritten: 4 mal 10⁻³\u00a0cm/s, 5\u00a0%, 2\u00a0As/cm³",
  );
});

test("a formula is set as mathematics", async () => {
  renderInApp("", () => <Tex tex="U_D" />);
  await expect.poll(() => page.getByRole("math").elements()).toHaveLength(1);
});

test("a value opens its formula, which stays and follows the settings while a slider is pressed", async () => {
  const app = renderInApp("#sim=junction&U=-5", () => (
    <div style={{ display: "flex", "justify-content": "space-between" }}>
      <Computed quantity="w" />
      <div data-track>
        <input type="range" aria-label="Regler" />
        <button type="button">Marke</button>
      </div>
      <button type="button">Daneben</button>
    </div>
  ));
  await userEvent.click(width());
  await expect.element(formula()).toBeVisible();
  await expect.element(formula().getByText("S. 122")).toBeVisible();
  const before = formula().element().textContent;
  await userEvent.click(page.getByRole("slider"));
  await userEvent.click(page.getByRole("button", { name: "Marke" }));
  now(() => app.change({ U: -2 }));
  await expect.element(formula()).toBeVisible();
  expect(formula().element().textContent).not.toBe(before);
  await userEvent.keyboard("{Escape}");
  await expect.element(formula()).not.toBeInTheDocument();
  await userEvent.click(width());
  await expect.element(formula()).toBeVisible();
  await userEvent.click(page.getByRole("button", { name: "Daneben" }));
  await expect.element(formula()).not.toBeInTheDocument();
  await userEvent.click(width());
  await expect.element(formula()).toBeVisible();
  await userEvent.keyboard("{Escape}");
  await expect.element(width()).toHaveFocus();
});

test("the row of a constant leads to the settings", async () => {
  const app = renderInApp("#sim=junction", () => <Computed quantity="w" />);
  await userEvent.click(width());
  await userEvent.click(
    formula()
      .getByRole("button", { name: /Konstante/ })
      .first(),
  );
  await expect.element(formula()).not.toBeInTheDocument();
  expect(app.dialog.constant()?.constant).toBeDefined();
});

/** The rows of the legend of the greatest field strength on a phone, and where their card ends */
async function legendOnPhone(fontSize: string) {
  await page.viewport(360, 800);
  const { style } = document.documentElement;
  style.fontSize = fontSize;
  onTestFinished(() => void style.removeProperty("font-size"));
  renderInApp("#sim=junction&U=-5&Wn=1e-4", () => <Computed quantity="Emax" />);
  await userEvent.click(
    page.getByRole("button", { name: /Größte Feldstärke/ }),
  );
  const card = page.getByRole("dialog", { name: /^Formel zu/ });
  await expect.element(card).toBeVisible();
  const rows = card.getByRole("listitem").elements();
  expect(rows.length).toBeGreaterThan(0);
  return { rows, end: card.element().getBoundingClientRect().right };
}

test.fails(
  "with a font of 24px the names in the legend of a formula stay readable on a phone, and the values inside",
  async () => {
    const { rows, end } = await legendOnPhone("24px");
    for (const row of rows) {
      // With one letter in each line it would be higher than wide.
      const { width, height } = row.getBoundingClientRect();
      expect(height, row.textContent).toBeLessThan(width);
      for (const part of row.querySelectorAll("span"))
        expect(
          part.getBoundingClientRect().right,
          row.textContent,
        ).toBeLessThanOrEqual(end);
    }
  },
);

test("with the usual font each value in the legend stands beside its name", async () => {
  const { rows } = await legendOnPhone("16px");
  // The name, below it the kind of the value
  for (const row of rows)
    expect(row.getBoundingClientRect().height, row.textContent).toBeLessThan(
      80,
    );
});
