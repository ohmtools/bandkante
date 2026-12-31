import { expect, test, vi } from "vitest";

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

const paste = async (link: string) => {
  const heard = new Promise((done) =>
    addEventListener("hashchange", done, { once: true }),
  );
  location.hash = link;
  await heard;
  now(() => {});
};

test.fails(
  "a pasted link without constants opens with none, also where the browser stores nothing",
  async () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("", "QuotaExceededError");
    });
    const app = open("#sim=junction&U=0.4");
    now(() => app.constants.set("Wg_Si", 1));
    await paste("#sim=junction&U=0.45&ND=1e16");
    expect(app.constants.changed()).toEqual({});
    wait(250);
    expect(location.hash).not.toContain("c.Wg_Si");
  },
);

test("after a pasted link with the constants of the device the next change is still stored", async () => {
  const app = open("#sim=junction&U=0.4");
  now(() => app.constants.set("Wg_Si", 1.15));
  await paste("#sim=junction&U=0.45&c.Wg_Si=1.15");
  expect(app.constants.changed()).toEqual({ Wg_Si: 1.15 });
  now(() => app.constants.set("Wg_Si", 1.2));
  expect(localStorage.getItem(KEY)).toBe('{"Wg_Si":1.2}');
});
