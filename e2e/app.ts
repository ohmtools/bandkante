import {
  expect,
  test as base,
  type Locator,
  type Page,
} from "@playwright/test";

export { expect };

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** What a user finds on the screen, by the names a screen reader says; the phone has some of it in other places. */
export class App {
  readonly page: Page;
  readonly phone: boolean;
  readonly device: Locator;
  readonly lens: Locator;

  constructor(page: Page, phone: boolean) {
    this.page = page;
    this.phone = phone;
    this.device = page.getByRole("img", { name: /^Effekt: / });
    this.lens = page.getByRole("img", { name: /^Linse: / });
  }

  async open(hash = "") {
    await this.page.goto(`/${hash}`);
    await drawn(this.device);
  }

  press(target: Locator) {
    return this.phone ? target.tap() : target.click();
  }

  button(name: string | RegExp) {
    return this.page.getByRole("button", { name, exact: true });
  }

  slider(name: string) {
    return this.page.getByRole("slider", { name, exact: true });
  }

  /** The value of a parameter, which opens a field to type in */
  value(name: string) {
    return this.button(new RegExp(`^${escaped(name)}: .*, Wert eingeben$`));
  }

  async type(name: string, text: string) {
    await this.press(this.value(name));
    const field = this.page.getByRole("textbox", { name, exact: true });
    await field.fill(text);
    await field.press("Enter");
    await expect(field).toBeHidden();
  }

  /** A calculated value, which opens its formula */
  computed(name: string) {
    return this.button(new RegExp(`^${escaped(name)}: `));
  }

  async effect(name: string) {
    await expect(
      this.page.getByRole("img", { name: `Effekt: ${name}`, exact: true }),
    ).toBeVisible();
  }

  async simulation(name: string) {
    const tab = this.page
      .getByRole("tablist", { name: "Simulationen" })
      .getByRole("tab", { name, exact: true });
    await this.press(tab);
    await expect(tab).toHaveAttribute("aria-selected", "true");
  }

  /** An entry of the open menu, on the phone of the drawer that stands for it */
  entry(name: string | RegExp) {
    const byRole = (role: "menuitem" | "menuitemradio") =>
      this.page.getByRole(role, { name, exact: true });
    const inList = this.page
      .getByRole("dialog")
      .last()
      .getByRole("listitem")
      .getByRole("button", { name, exact: true });
    const entry = byRole("menuitem").or(byRole("menuitemradio"));
    return this.phone ? entry.or(inList) : entry;
  }

  async pick(menu: string | RegExp, name: string | RegExp) {
    await this.press(this.button(menu));
    await this.press(this.entry(name));
    await expect(this.entry(name)).toHaveCount(0);
  }

  async pickLens(name: string) {
    if (this.phone) await this.pick(/^Linse: /, name);
    else await this.press(this.page.getByRole("tab", { name, exact: true }));
    await expect(
      this.page.getByRole("img", { name: `Linse: ${name}`, exact: true }),
    ).toBeVisible();
  }

  /** What stands in the column on the left of the device, on the phone behind a button */
  async setup(then: () => Promise<void>) {
    if (!this.phone) return then();
    await this.press(this.button("Aufbau"));
    await then();
    await this.page.keyboard.press("Escape");
    await expect(this.page.getByRole("dialog")).toHaveCount(0);
  }

  /** A sidebar, on the phone a page of its own */
  panel(name: string) {
    return this.page.getByRole("region", { name, exact: true });
  }

  async openPanel(name: string) {
    await this.press(this.button(name));
    await expect(this.panel(name)).toBeVisible();
    return this.panel(name);
  }

  async closePanel(name: string) {
    await this.press(
      this.panel(name).getByRole("button", {
        name: this.phone ? "Zurück" : "Schließen",
        exact: true,
      }),
    );
    await expect(this.panel(name)).toBeHidden();
  }

  async settings(section: string) {
    await this.press(this.button("Einstellungen"));
    const all = this.phone
      ? this.panel("Einstellungen")
      : this.page.getByRole("dialog", { name: "Einstellungen" });
    await this.press(
      all.getByRole("button", { name: new RegExp(`^${section}`) }),
    );
    const open = this.phone ? this.panel(section) : all;
    await expect(
      open.getByRole("heading", { name: section, exact: true }),
    ).toBeVisible();
    return open;
  }

  async closeSettings() {
    if (this.phone) {
      await this.press(this.button("Zurück"));
      await expect(this.panel("Einstellungen")).toBeVisible();
      await this.press(this.button("Zurück"));
      await expect(this.panel("Einstellungen")).toBeHidden();
      // The browser still goes back an entry; to navigate meanwhile would be called off.
      await this.page.waitForFunction(
        () => !window.navigation.currentEntry?.getState(),
      );
    } else {
      await this.page.keyboard.press("Escape");
      await expect(this.page.getByRole("dialog")).toHaveCount(0);
    }
  }
}

export const test = base.extend<{
  app: App;
  expectedErrors: RegExp;
  failOnErrors: void;
}>({
  app: async ({ page, isMobile }, provide) => provide(new App(page, isMobile)),
  // WebKit does not know this part of the viewport yet
  expectedErrors: [/interactive-widget/, { option: true }],
  failOnErrors: [
    async ({ context, expectedErrors }, provide) => {
      const errors: string[] = [];
      context.on("weberror", (error) => {
        const message = String(error.error());
        if (!expectedErrors.test(message)) errors.push(message);
      });
      context.on("console", (message) => {
        if (message.type() === "error" && !expectedErrors.test(message.text()))
          errors.push(message.text());
      });
      await provide();
      expect(errors, "errors in the console").toEqual([]);
    },
    { auto: true },
  ],
});

/** For tests of what is there, not of how it comes */
export const WITHOUT_MOTION = {
  contextOptions: { reducedMotion: "reduce" },
} as const;

/** The pixels of a canvas as one short value: the same picture gives the same one, an empty canvas 0. */
export const picture = (canvas: Locator) =>
  canvas.evaluate((element) => {
    const { width, height } = element as HTMLCanvasElement;
    const { data } = (element as HTMLCanvasElement)
      .getContext("2d")!
      .getImageData(0, 0, width, height);
    return new Uint32Array(data.buffer).reduce(
      (hash, pixel) => (Math.imul(hash, 31) + pixel) | 0,
      0,
    );
  });

export const drawn = (canvas: Locator) =>
  expect.poll(() => picture(canvas), "the picture is drawn").not.toBe(0);

export const changesFrom = (canvas: Locator, before: number) =>
  expect.poll(() => picture(canvas), "another picture").not.toBe(before);

export const returnsTo = (canvas: Locator, before: number) =>
  expect.poll(() => picture(canvas), "the picture from before").toBe(before);

/** Lets the app draw this many frames: about half a second, in which its numbers follow several times. */
export const frames = (page: Page, count = 30) =>
  page.evaluate(
    (n) =>
      new Promise<void>((done) => {
        const next = (left: number) =>
          left ? requestAnimationFrame(() => next(left - 1)) : done();
        next(n);
      }),
    count,
  );
