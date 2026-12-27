import { expect, test, WITHOUT_MOTION } from "./app";

test.use(WITHOUT_MOTION);

test("on paper the heading of the measurement stands on the sheet of what follows it", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const panel = app.panel("Messung");
  // What is a heading stands in the outline of the file, with its sheet.
  await panel
    .getByRole("button", { name: /^Diagramm wählen: / })
    .evaluate((one) => {
      one.role = "heading";
      one.ariaLevel = "3";
      one.ariaLabel = "Chart";
      one.textContent = "Chart";
    });
  const sheets = await page.pdf({ format: "A4", outline: true, tagged: true });
  const file = sheets.toString("latin1");
  const sheetOf = (title: string) =>
    new RegExp(`/Title \\(${title}\\)[^]*?/Dest \\[(\\d+) 0 R`).exec(file)?.[1];
  expect(sheetOf("Chart")).toBeDefined();
  expect(sheetOf("Messung")).toBe(sheetOf("Chart"));
});
