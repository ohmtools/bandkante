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

test("on paper the chart of the measurement is as wide as its place", async ({
  app,
  page,
}) => {
  // The sheets are made without asking those who watch a size.
  await page.addInitScript(() => {
    const Observer = ResizeObserver;
    window.ResizeObserver = class extends Observer {
      constructor(tell: ResizeObserverCallback) {
        super((...news) => {
          if (!matchMedia("print").matches) tell(...news);
        });
      }
    };
  });
  await app.open("#sim=mosfet");
  const chart = app.panel("Messung").getByRole("img").first();
  /** Which part of its place the drawing takes */
  const filled = () =>
    chart.evaluate((svg) => {
      const place = svg.getBoundingClientRect();
      const drawn = [...svg.querySelectorAll("path, line, text")].map((one) =>
        one.getBoundingClientRect(),
      );
      const right = Math.max(...drawn.map((one) => one.right));
      return (right - place.left) / place.width;
    });
  await expect.poll(filled).toBeGreaterThan(0.95);
  await page.emulateMedia({ media: "print" });
  await expect.poll(filled).toBeGreaterThan(0.95);
});
