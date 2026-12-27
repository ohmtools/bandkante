import { expect, test } from "./app";
import { boxOf } from "./bench";

/** Names from CSS anchor positioning, which Safari knows from 26 on */
const ANCHORS = /\b(anchor\(|anchor-name|position-anchor|position-try)/g;

test("in a browser that knows no CSS anchors the range of a value field stands next to it and not on what is typed", async ({
  app,
  page,
}) => {
  await page.route(/\.css($|\?)/, async (route) => {
    const response = await route.fetch();
    const css = await response.text();
    await route.fulfill({ response, body: css.replace(ANCHORS, "unknown-$1") });
  });
  await app.open("#sim=junction&U=0.3");
  await app.press(app.value("Spannung"));
  const field = await boxOf(page.getByRole("textbox", { name: "Spannung" }));
  const range = await boxOf(page.getByText(/^Bereich /));
  // Below or above its field, and next to it
  const gap = Math.max(
    range.y - field.y - field.height,
    field.y - range.y - range.height,
  );
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(field.height);
});
