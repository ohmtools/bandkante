import { expect, test } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";

import ConstantsSection from "./constants-section";

test("the question goes with its answer, and the greyed out button keeps the focus", async () => {
  const app = renderInApp("#sim=junction&c.Wg_Si=1.15", () => (
    <ConstantsSection />
  ));
  const button = page.getByRole("button", { name: "Alle zurücksetzen" });
  const question = page.getByRole("alertdialog");
  (button.element() as HTMLElement).focus();
  await userEvent.keyboard("{Enter}");
  await userEvent.click(
    question.getByRole("button", { name: "Alle zurücksetzen" }),
  );
  await expect.element(question).not.toBeInTheDocument();
  expect(app.constants.changed()).toEqual({});
  await expect.element(button).toHaveAttribute("aria-disabled", "true");
  await expect.element(button).toHaveFocus();
  await userEvent.keyboard("{Enter}");
  await expect.element(question).not.toBeInTheDocument();
});
