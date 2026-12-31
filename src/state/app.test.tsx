import { describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";

import { type Constants, DEFAULTS } from "~/lib/constants";
import { centeredToast, toast } from "~/lib/ohmtools/toasts";
import { INITIAL, type Patch, settingsWith } from "~/lib/parameters";
import { PRESETS } from "~/lib/presets";
import { scaleOf } from "~/lib/scales";
import type { SettingsOf } from "~/lib/settings";

import { text } from "./language";
import type { AppState } from "./app";
import { appsByHand, now, wait } from "./testing";

vi.mock(import("~/lib/ohmtools/toasts"), { spy: true });

const open = appsByHand();

const stored = (key: string) => {
  const text = localStorage.getItem(`bandkante:${key}`);
  return text === null ? null : (JSON.parse(text) as unknown);
};
/** What another tab does */
const storeElsewhere = (key: string, value: unknown) =>
  now(() => {
    const [name, newValue] = [`bandkante:${key}`, JSON.stringify(value)];
    localStorage.setItem(name, newValue);
    dispatchEvent(
      new StorageEvent("storage", {
        key: name,
        newValue,
        storageArea: localStorage,
      }),
    );
  });

describe("the settings", () => {
  it("are kept for each simulation; the first visit begins with the junction", () => {
    const app = open();
    expect(app.simulation()).toBe("junction");
    now(() => app.change({ U: 0.45 }));
    now(() => app.setSimulation("mosfet"));
    expect(app.settings()).toEqual(INITIAL.mosfet);
    expect(app.moment().simulation).toBe("mosfet");
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toMatchObject({ U: 0.45 });
    expect(app.steady().settings).toBe(app.settings());
  });

  it("go back while a constant forbids them, and are there again once it is reset", () => {
    const app = open("#sim=junction&NA=1e19&ND=1e19&U=0.9");
    const before = app.settings();
    now(() => app.constants.set("jMax", 1));
    expect(app.settings()).not.toEqual(before);
    now(() => app.constants.reset("jMax"));
    expect(app.settings()).toEqual(before);
  });

  it("stop at a limit, with its reason", () => {
    const app = open("#sim=junction&NA=1e19&ND=1e19&Wp=1e-5&Wn=1e-5&U=0.5");
    now(() => app.change({ U: 1 }));
    expect(app.settings()).toMatchObject({
      U: expect.closeTo(0.9339, 3) as number,
    });
    expect(centeredToast.bottom).toHaveBeenCalledExactlyOnceWith(
      text("limitReached"),
      expect.objectContaining({ description: text("limitReasons.current") }),
    );
  });

  it("are those of the start after a reset; constants, lens, chart and shadows stay", () => {
    const app = open();
    now(() => app.change({ U: 0.45 }));
    now(() => app.shadows.freeze());
    now(() => app.constants.set("Wg_Si", 1.1));
    now(() => app.setLens("field"));
    now(() => app.setChart("caps"));
    now(() => app.reset());
    expect(app.settings()).toEqual(INITIAL.junction);
    expect(app.presets.present()).toBe("initial");
    expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
    expect([app.lens(), app.chart()]).toEqual(["field", "caps"]);
    expect(app.shadows.list()).toHaveLength(1);
  });
});

describe("where a changed constant forbids their voltages", () => {
  it.each<[string, (app: AppState) => void, Patch]>([
    ["the reset", (app) => app.reset(), {}],
    ["a preset", (app) => app.presets.apply("short"), PRESETS.mosfet.short.set],
  ])("%s sets all else, and says so", (_, act, set) => {
    const app = open("#sim=mosfet&T=400&NA=1e15&L=1e-2&UGS=0&c.EoxBD=1.5e6");
    const wanted = settingsWith("mosfet", set) as SettingsOf["mosfet"];
    const { UGS, UDS, ...others } = wanted;
    now(() => act(app));
    expect(app.settings()).toMatchObject(others);
    const given = app.settings() as SettingsOf["mosfet"];
    expect(given.UGS).toBeLessThan(UGS);
    expect(given.UDS).toBeLessThan(UDS);
    expect(centeredToast.bottom).toHaveBeenCalledExactlyOnceWith(
      text("limitReached"),
      expect.objectContaining({ description: text("limitReasons.oxide") }),
    );
    now(() => app.constants.reset());
    expect(app.settings()).toEqual(wanted);
  });
});

it("a preset is ticked again after ten steps of a slider away and back", () => {
  const app = open();
  const scale = scaleOf("junction", "NA", app.settings(), DEFAULTS);
  let share = scale.shareOf(INITIAL.junction.NA);
  const steps = (by: number) => {
    for (let i = 0; i < 10; i++)
      now(() => app.change({ NA: scale.valueAt((share += by)) }));
  };
  steps(scale.step);
  expect(app.presets.present()).toBeUndefined();
  steps(-scale.step);
  expect(app.presets.present()).toBe("initial");
  now(() => app.setSimulation("bipolar"));
  expect(app.presets.present()).toBe("initial");
});

describe("the address", () => {
  it("follows a change after a moment, once, without a new entry", () => {
    const app = open();
    wait(250);
    expect(location.hash).toBe(app.link());
    const entries = history.length;
    const replace = vi.spyOn(history, "replaceState");
    now(() => app.change({ U: 0.1 }));
    now(() => app.change({ U: 0.2 }));
    expect(app.link()).toContain("&U=0.2&");
    wait(250);
    expect(location.hash).toBe(app.link());
    now(() => app.change({ U: 0.3 }));
    now(() => app.change({ U: 0.2 }));
    wait(1000);
    expect(replace).toHaveBeenCalledTimes(1);
    expect(history.length).toBe(entries);
  });

  it("is written by the next change where the browser refuses once", () => {
    const app = open("#sim=junction");
    wait(250);
    const before = location.hash;
    vi.spyOn(history, "replaceState").mockImplementationOnce(() => {
      throw new DOMException("Too many calls", "SecurityError");
    });
    now(() => app.change({ U: 0.1 }));
    wait(250);
    expect(location.hash).toBe(before);
    now(() => app.change({ U: 0.2 }));
    wait(250);
    expect(location.hash).toBe(app.link());
  });

  it.each(["#about", "#sim=solar", "#"])(
    "says again what is shown where one is typed that says nothing: %s",
    async (typed) => {
      const app = open("#sim=junction&U=0.2");
      wait(250);
      const heard = new Promise((done) =>
        addEventListener("hashchange", done, { once: true }),
      );
      location.hash = typed;
      await heard;
      wait(250);
      expect(app.settings()).toMatchObject({ U: 0.2 });
      expect(location.hash).toBe(app.link());
    },
  );

  it("stays as it was pasted, and counts at once", async () => {
    const app = open("#sim=junction&U=0.2");
    now(() => app.change({ U: 0.3 }));
    const heard = new Promise((done) =>
      addEventListener("hashchange", done, { once: true }),
    );
    location.hash = "#sim=mosfet&UGS=1.5&lens=along&c.muChN=300";
    await heard;
    now(() => {});
    expect(app.simulation()).toBe("mosfet");
    expect(app.settings()).toMatchObject({ UGS: 1.5 });
    expect(app.lens()).toBe("along");
    expect(app.constants.changed()).toEqual({ muChN: 300 });
    wait(1000);
    expect(location.hash).toMatch(/^#sim=mosfet&.*UGS=1\.5/);
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toMatchObject({ U: 0.3 });
  });
});

describe("the constants", () => {
  it("of a link hold in place of the stored ones and are not stored, nor is a change in them", () => {
    localStorage.setItem("bandkante:constants", '{"Wg_Si":1.15}');
    const app = open("#sim=junction&U=0.1&c.Wg_Ge=0.6");
    expect(app.constants.changed()).toEqual({ Wg_Ge: 0.6 });
    now(() => app.constants.set("q", 1.6e-19));
    expect(app.link()).toContain("&c.Wg_Ge=0.6&c.q=1.6e-19");
    expect(stored("constants")).toEqual({ Wg_Si: 1.15 });
    storeElsewhere("constants", { Wg_Si: 1.2 });
    expect(app.constants.changed()).toEqual({ Wg_Ge: 0.6, q: 1.6e-19 });
  });

  it("are stored, and those of another tab count at once without being written again", () => {
    const app = open();
    now(() => app.constants.set("Wg_Si", 1.1));
    expect(stored("constants")).toEqual({ Wg_Si: 1.1 });
    const write = vi.spyOn(Storage.prototype, "setItem");
    storeElsewhere("constants", { Wg_Si: 1.2 });
    expect(app.constants.all().Wg_Si).toBe(1.2);
    expect(
      write.mock.calls.filter(([key]) => key === "bandkante:constants"),
    ).toHaveLength(1);
    now(() => app.constants.set("Wg_Si", DEFAULTS.Wg_Si));
    expect(app.constants.changed()).toEqual({});
  });
});

it("a page that comes back from the history reads what other tabs have stored meanwhile", () => {
  const app = open();
  localStorage.setItem("bandkante:constants", '{"Wg_Si":1.1}');
  now(() => dispatchEvent(new PageTransitionEvent("pageshow")));
  expect(app.constants.changed()).toEqual({});
  now(() =>
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
});

it.each<[string, () => void]>([
  [
    "is blocked",
    () => {
      for (const name of ["getItem", "setItem"] as const)
        vi.spyOn(Storage.prototype, name).mockImplementation(() => {
          throw new DOMException("", "SecurityError");
        });
    },
  ],
  [
    "is full",
    () =>
      void vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new DOMException("", "QuotaExceededError");
      }),
  ],
])(
  "a page that comes back from the history keeps what it has where the storage %s",
  (_, refuse) => {
    localStorage.setItem("bandkante:constants", '{"Wg_Si":1.15}');
    refuse();
    const app = open();
    now(() => app.constants.set("Wg_Si", 1.1));
    now(() => app.shadows.freeze());
    now(() =>
      dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })),
    );
    now(() =>
      dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
    );
    expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
    expect(app.shadows.list()).toHaveLength(1);
  },
);

describe("the status", () => {
  const statusWith = (
    constants: Partial<Constants>,
    hash = "#sim=junction",
  ) => {
    const said = Object.entries(constants).map(
      ([key, value]) => `&c.${key}=${value}`,
    );
    const { kind, constant } = open(hash + said.join("")).status;
    return [kind(), constant()];
  };

  it("says what changed constants do, and where to look first", () => {
    expect(statusWith({})).toEqual([undefined, undefined]);
    expect(statusWith({}, "#sim=bipolar")).toEqual([undefined, undefined]);
    expect(statusWith({ Wg_Si: 1.1 })).toEqual(["changed", "Wg_Si"]);
    expect(statusWith({ q: 1.6e-19, Wg_Si: 0.3 })).toEqual([
      "unreliable",
      "Wg_Si",
    ]);
  });
});

describe("what this device remembers", () => {
  it("is written at a change only, and is there again", () => {
    let app = open();
    const write = vi.spyOn(Storage.prototype, "setItem");
    wait(1000);
    expect(write.mock.contexts).not.toContain(localStorage);
    now(() => app.setLens("field"));
    now(() => app.setChart("caps"));
    now(() => app.panels.show("guide", { still: true }));
    now(() => app.setSimulation("bipolar"));
    app = open();
    expect(app.simulation()).toBe("bipolar");
    expect(app.panels.open()).toEqual(["guide"]);
    now(() => app.setSimulation("junction"));
    expect([app.lens(), app.chart()]).toEqual(["field", "caps"]);
  });

  it("is the lens chosen last for each simulation, not that of a link or of another tab's past", () => {
    localStorage.setItem("bandkante:lens", '{"junction":"field"}');
    const app = open("#sim=junction&U=0.2&lens=densities");
    now(() => app.setSimulation("mosfet"));
    now(() => app.setLens("along"));
    expect(stored("lens")).toMatchObject({ junction: "field" });
    storeElsewhere("lens", { junction: "minorities", mosfet: "along" });
    now(() => app.setLens("cross"));
    expect(stored("lens")).toMatchObject({
      junction: "minorities",
      mosfet: "cross",
    });
  });

  it("is the chart and the slow motion chosen last for each simulation, also in another tab", () => {
    const app = open();
    now(() => app.setSimulation("mosfet"));
    const { tempo } = app;
    storeElsewhere("chart", { junction: "caps" });
    storeElsewhere("tempo", { junction: { ...tempo.now(), step: 0.1 } });
    now(() => app.setChart("transfer"));
    now(() => tempo.set({ ...tempo.now(), step: 0.2 }));
    expect(stored("chart")).toMatchObject({
      junction: "caps",
      mosfet: "transfer",
    });
    expect(stored("tempo")).toMatchObject({
      junction: { step: 0.1 },
      mosfet: { step: 0.2 },
    });
    // What this tab shows stays.
    now(() => app.setSimulation("junction"));
    expect([app.chart(), tempo.now().step]).toEqual(["iv", 0.05]);
  });

  it("is the lens chosen by hand in place of that of a link", () => {
    localStorage.setItem("bandkante:lens", '{"junction":"field"}');
    const app = open("#sim=junction&U=0.2&lens=densities");
    now(() => app.setLens("minorities"));
    expect(stored("lens")).toMatchObject({ junction: "minorities" });
  });

  it("are the other simulations of this tab, if the address has a link", () => {
    let app = open();
    now(() => app.change({ U: 0.3 }));
    now(() => app.setSimulation("mosfet"));
    now(() => app.change({ UGS: 2 }));
    wait(250);
    app = open(location.hash);
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toMatchObject({ U: 0.3 });
    app = open();
    now(() => app.setSimulation("junction"));
    expect(app.settings()).toEqual(INITIAL.junction);
  });

  it("is nothing where the browser refuses, and all works", () => {
    const refuse = () => {
      throw new DOMException("", "SecurityError");
    };
    for (const name of ["getItem", "setItem", "removeItem"] as const)
      vi.spyOn(Storage.prototype, name).mockImplementation(refuse);
    const app = open();
    now(() => app.setLens("field"));
    now(() => app.constants.set("Wg_Si", 1.1));
    now(() => app.shadows.freeze());
    expect(app.lens()).toBe("field");
    expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
    expect(app.shadows.list()).toHaveLength(1);
  });

  it("opens the measurement on a first visit, on a wide window only", async () => {
    expect(open().panels.open()).toEqual(["measure"]);
    await page.viewport(390, 844);
    expect(open().panels.open()).toEqual([]);
  });
});

describe("shadows", () => {
  it("keep a setting with its constants, and give both back", () => {
    const app = open();
    now(() => app.change({ U: 0.45 }));
    now(() => app.constants.set("Wg_Si", 1.1));
    now(() => app.shadows.freeze());
    const [shadow] = app.shadows.list();
    expect(app.shadows.refusal()).toBe(text("shadowExists"));
    now(() => app.shadows.freeze());
    expect(app.shadows.list()).toHaveLength(1);
    now(() => app.constants.reset());
    now(() => app.reset());
    expect(app.shadows.refusal()).toBeUndefined();
    const [{ state, colour }] = app.shadows.states();
    expect(colour).toBe("grey");
    expect(state).toMatchObject({
      settings: { U: 0.45 },
      constants: { Wg_Si: 1.1 },
    });
    now(() => app.shadows.apply(shadow));
    expect(app.settings()).toMatchObject({ U: 0.45 });
    expect(app.constants.changed()).toEqual({ Wg_Si: 1.1 });
  });

  it("are frozen over http, too, where the browser gives out no UUID", () => {
    vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
      throw new TypeError("crypto.randomUUID is not a function");
    });
    const app = open();
    for (const U of [0.1, 0.2]) {
      now(() => app.change({ U }));
      now(() => app.shadows.freeze());
    }
    const [one, other] = app.shadows.list();
    expect(one.id).not.toBe(other.id);
  });

  it("come back to their own simulation, and those without room say so", () => {
    const app = open();
    for (const U of [0, 0.1, 0.2, 0.3]) {
      now(() => app.change({ U }));
      now(app.shadows.freeze);
    }
    const before = app.shadows.list();
    now(app.shadows.clear);
    const undo = vi.mocked(toast).mock.lastCall![1]!.action!.onAction;
    for (const U of [0.4, 0.5, 0.6, 0.7]) {
      now(() => app.change({ U }));
      now(app.shadows.freeze);
    }
    const since = app.shadows.list();
    now(() => app.setSimulation("crystal"));
    now(() => undo!(undefined, {} as never));
    expect(app.shadows.list()).toEqual([]);
    expect(toast).toHaveBeenLastCalledWith(
      text("shadowsFull", { n: "6" }),
      expect.anything(),
    );
    now(() => app.setSimulation("junction"));
    // Those frozen since have taken the first colours.
    expect(app.shadows.list()).toEqual([
      ...since,
      { ...before[0], color: "violet" },
      { ...before[1], color: "blue" },
    ]);
  });

  it("of another tab are there at once; each simulation has its own", () => {
    const app = open();
    now(() => app.shadows.freeze());
    const { junction } = stored("shadows") as { junction: object[] };
    storeElsewhere("shadows", {
      junction: [...junction, { ...junction[0], id: "b", params: { U: 0.2 } }],
    });
    expect(app.shadows.list()).toHaveLength(2);
    now(() => app.shadows.remove("b"));
    expect(app.shadows.list()).toHaveLength(1);
    now(() => app.setSimulation("crystal"));
    expect(app.shadows.list()).toEqual([]);
  });
});
