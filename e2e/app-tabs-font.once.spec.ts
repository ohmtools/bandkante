import { expect, test, WITHOUT_MOTION } from "./app";

// Text at 150 %, set in the browser: only Chromium lets a test set it.
test.use({
  ...WITHOUT_MOTION,
  viewport: { width: 360, height: 800 },
  launchOptions: { args: ["--blink-settings=defaultFontSize=24"] },
});

test("360 × 800 with a font of 24px: no tab of a simulation has its name cut to 'MOS…'", async ({
  app,
  page,
}) => {
  await app.open("#sim=junction");
  const tabs = page.getByRole("tablist", { name: "Simulationen" });
  await expect(tabs.getByRole("tab", { name: "MOSFET" })).toBeVisible();
  const cut = await tabs
    .getByRole("tab")
    .evaluateAll((all) =>
      all
        .filter((tab) =>
          [tab, ...tab.querySelectorAll("*")].some(
            (one) => one.scrollWidth > one.clientWidth + 1,
          ),
        )
        .map((tab) => tab.textContent),
    );
  expect(cut).toEqual([]);
});
