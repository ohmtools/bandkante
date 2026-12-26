import {
  changesFrom,
  drawn,
  expect,
  picture,
  test,
  WITHOUT_MOTION,
} from "./app";
import { chartButton, measurement } from "./app-parts";
import { boxOf } from "./bench";

test.use(WITHOUT_MOTION);

test("the measurement follows the device, switches its chart and closes", async ({
  app,
}) => {
  await app.open("#sim=junction&U=0.45");
  const panel = await measurement(app);
  await expect(
    panel.getByRole("img", { name: /^Kennlinie\. U = 450 mV/ }),
  ).toBeVisible();
  await expect(panel.getByText("Ideale Diode")).toBeVisible();
  await app.pick(chartButton, "Kapazitäten über U");
  const chart = panel.getByRole("img", { name: /^Kapazitäten über U\. / });
  await expect(chart).toBeVisible();
  const before = (await chart.getAttribute("aria-label"))!;

  await app.closePanel("Messung");
  await app.type("Spannung", "-3");
  await app.openPanel("Messung");
  await expect(chart).not.toHaveAccessibleName(before);
});

test("the map shows where the device is, moves it and stays", async ({
  app,
}) => {
  await app.open();
  const map = await app.openPanel("Landkarte der Effekte");
  const cells = map.getByRole("img", { name: /^Landkarte über / });
  await expect(cells).toHaveAccessibleName(
    "Landkarte über Spannung U in V und Donatoren ND in cm⁻³. Aktueller Zustand: Gleichgewicht.",
  );
  await drawn(cells);
  await expect(map.getByText("Du bist hier")).toBeVisible();

  const point = map.getByRole("slider", { name: "Zustand auf der Landkarte" });
  await expect(point).toHaveAttribute(
    "aria-valuetext",
    "Spannung U 0 V, Donatoren ND 4,5·10¹⁴ cm⁻³",
  );
  await point.focus();
  for (let i = 0; i < 8; i++) await point.press("ArrowRight");
  await expect(map.getByText("Ideale Diode")).toBeVisible();
  await expect(cells).toHaveAccessibleName(/Ideale Diode\.$/);

  const before = await picture(cells);
  await app.pick(/^Achsen: /, "NA über U");
  await changesFrom(cells, before);
  await expect(app.button(/^Achsen: /)).toHaveText("NA über U");

  await app.closePanel("Landkarte der Effekte");
  await app.effect("Ideale Diode");
  await expect(app.value("Spannung")).not.toHaveText("0 V");
  // The choice of the axes is kept
  await app.openPanel("Landkarte der Effekte");
  await expect(app.button(/^Achsen: /)).toHaveText("NA über U");
});

test("a press on the map puts the device there", async ({ app }) => {
  await app.open();
  const map = await app.openPanel("Landkarte der Effekte");
  const cells = map.getByRole("img", { name: /^Landkarte über / });
  await drawn(cells);
  const { width, height } = await boxOf(cells);
  const position = { x: 0.2 * width, y: 0.5 * height };
  // The picture itself lets the press through to what lies under it
  if (app.phone) await cells.tap({ position, force: true });
  else await cells.click({ position, force: true });
  await expect(
    map.getByRole("slider", { name: "Zustand auf der Landkarte" }),
  ).toHaveAttribute("aria-valuenow", /^(19|20|21)(\.|$)/);
  await expect(map.getByText("Sperrbetrieb")).toBeVisible();
  await app.closePanel("Landkarte der Effekte");
  await expect(app.value("Spannung")).toHaveText(/^−/);
});
