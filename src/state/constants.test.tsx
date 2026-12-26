import { expect, test } from "vitest";

import { appsByHand, now, wait } from "./testing";

const open = appsByHand();
const KEY = "bandkante:constants";

test("after a reload a changed constant is still that of the device, and the next change is stored", () => {
  let app = open("");
  now(() => app.constants.set("Wg_Si", 1.15));
  wait(250);
  expect(location.hash).toContain("c.Wg_Si=1.15");
  app = open(location.hash);
  now(() => app.constants.set("Wg_Si", 1.2));
  expect(localStorage.getItem(KEY)).toBe('{"Wg_Si":1.2}');
  now(() => app.constants.reset());
  expect(localStorage.getItem(KEY)).toBe("{}");
});
