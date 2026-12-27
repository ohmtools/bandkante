import { expect, picture, test, WITHOUT_MOTION } from "./app";
import { guide } from "./app-parts";
import { boxOf, middle } from "./bench";
import { noteWriting, openMap, show, written } from "./pictures";

test.use(WITHOUT_MOTION);

test("a finger moves the point of the map without scrolling the panel; a second one does nothing", async ({
  app,
  page,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "no way to move two fingers");
  await show(app, "junction");
  const { map, point } = await openMap(app);
  const box = await boxOf(map);
  const session = await page.context().newCDPSession(page);
  const touch = (
    type: "touchStart" | "touchMove" | "touchEnd" | "touchCancel",
    ...fingers: [x: number, y: number][]
  ) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: fingers.map(([x, y], id) => ({
        id,
        x: box.x + x * box.width,
        y: box.y + y * box.height,
      })),
    });
  const place = async () => {
    const { x, y } = middle(await boxOf(point));
    return [(x - box.x) / box.width, (y - box.y) / box.height];
  };
  const stands = async (x: number, y: number) => {
    await expect.poll(async () => (await place())[0]).toBeCloseTo(x, 1);
    expect((await place())[1]).toBeCloseTo(y, 1);
  };
  await touch("touchStart", [0.3, 0.3]);
  await stands(0.3, 0.3);
  await touch("touchMove", [0.3, 0.6]);
  await stands(0.3, 0.6);
  await touch("touchStart", [0.3, 0.6], [0.8, 0.2]);
  await touch("touchMove", [0.3, 0.6], [0.7, 0.2]);
  await stands(0.3, 0.6);
  await touch("touchMove", [0.4, 0.5], [0.7, 0.2]);
  await stands(0.4, 0.5);
  await touch("touchEnd");
  // A cancelled gesture lets go, too
  await touch("touchStart", [0.2, 0.2]);
  await stands(0.2, 0.2);
  await touch("touchCancel");
  await touch("touchStart", [0.6, 0.7]);
  await stands(0.6, 0.7);
  await touch("touchEnd");
  expect((await boxOf(map)).y, "nothing scrolled").toBe(box.y);
});

test("what a dot stands for is said below the lens, where the picture has no room for it", async ({
  app,
  page,
}) => {
  await show(app, "junction", { lens: "densities" });
  const lens = await boxOf(app.lens);
  for (const text of [/^1 Punkt ≙ .* Elektronen\/cm³/, /Löcher\/cm³$/]) {
    const said = page.getByText(text).filter({ visible: true }).first();
    await expect(said).toBeInViewport({ ratio: 1 });
    expect((await boxOf(said)).y).toBeGreaterThanOrEqual(
      lens.y + lens.height - 1,
    );
  }
});

test("the picture stays while the page with the map is open, and shows the new state after it", async ({
  app,
}) => {
  await show(app, "junction");
  const before = await picture(app.device);
  const { map } = await openMap(app);
  const { width, height } = await boxOf(map);
  await map.tap({
    position: { x: 0.2 * width, y: 0.5 * height },
    force: true,
  });
  await app.closePanel("Landkarte der Effekte");
  await app.effect("Sperrbetrieb");
  await expect.poll(() => picture(app.device)).not.toBe(before);
});

test("the guide's step with the six states under the gate shows which of them it is", async ({
  app,
  page,
}) => {
  await noteWriting(page);
  await show(app, "mosfet");
  const steps = guide(app);
  await steps.open();
  await steps.goTo(2);
  await steps.goTo(3);
  await expect(page.getByText("Sechs Zustände unter dem Gate")).toBeVisible();
  const state = /^(Substrat · )?(Verarmung|Schwache Inversion)$/;
  const outside = page.getByText(state).filter({ visible: true });
  await expect
    .poll(async () => {
      const inLens = (await written(app.lens)).filter(({ text }) =>
        state.test(text),
      );
      return inLens.length + (await outside.count());
    })
    .toBeGreaterThan(0);
});
