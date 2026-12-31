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

test.fails(
  "a constant smaller than a rounding of the settings can be changed again, and a shadow with another one is another",
  () => {
    const app = open("#sim=junction&U=0.4");
    now(() => app.constants.set("q", 1.8e-19));
    now(() => app.shadows.freeze());
    now(() => app.constants.set("q", 2.4e-19));
    expect(app.constants.all().q).toBe(2.4e-19);
    expect(app.shadows.refusal()).toBeUndefined();
    now(() => app.shadows.apply(app.shadows.list()[0]));
    expect(app.constants.all().q).toBe(1.8e-19);
  },
);
