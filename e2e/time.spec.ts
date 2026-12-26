import { expect, test } from "./app";
import {
  current,
  finalCurrent,
  look,
  movesOn,
  pause,
  prepare,
  realTime,
  slowMotion,
  standsStill,
  switchOn,
} from "./time";

test.beforeEach(prepare);

test("a process runs, stands still in the pause, goes on after it and comes to its end", async ({
  app,
}) => {
  await switchOn(app);
  await movesOn(app, await look(app));

  await pause(app);
  const paused = await standsStill(app);

  await app.press(app.button("Weiter"));
  await movesOn(app, paused);

  await slowMotion(app, "10k");
  if (!app.phone) await expect.poll(() => realTime(app)).toBeNull();
  await expect(current(app)).toHaveText(await finalCurrent(app));
});
