import { createLocalStorage } from "@ui-sdk/core";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { language } from "./language";
import { now } from "./testing";

const storage = createLocalStorage("bandkante-locale");
beforeEach(() => now(storage.remove));
afterEach(() => now(storage.remove));

test("is that of the device, also where the browser leaves the list of its languages empty", () => {
  const languages = vi.spyOn(navigator, "languages", "get");
  languages.mockReturnValue(["fr-FR", "en-GB", "de-DE"]);
  expect(language()).toBe("en");
  languages.mockReturnValue([]);
  vi.spyOn(navigator, "language", "get").mockReturnValue("de-AT");
  expect(language()).toBe("de");
});

test("a page that comes back from the history has the language chosen in another tab meanwhile", () => {
  now(() => storage.set("de"));
  // As another tab does it while this page sleeps: nothing says so here.
  localStorage.setItem("bandkante-locale", "en");
  now(() =>
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })),
  );
  expect(language()).toBe("en");
});
