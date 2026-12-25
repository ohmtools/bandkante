import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { toast } from "~/lib/ohmtools/toasts";

import { keepOffline } from "./updates";

interface Options {
  onNeedRefresh: () => void;
  onRegisteredSW: (url: string, registration: object) => void;
}

const { registerSW } = vi.hoisted(() => ({
  registerSW: vi.fn<(options: Options) => () => void>(() => () => {}),
}));
vi.mock("virtual:pwa-register", () => ({ registerSW }));
vi.mock("~/lib/ohmtools/toasts", () => ({ toast: vi.fn() }));

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout"] }));
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const waiting = { waiting: {} };

/** What the plugin and the browser report, then the look a while later */
function register(
  registration: object,
  { isTold = false, isFirst = false } = {},
) {
  vi.spyOn(navigator.serviceWorker, "controller", "get").mockReturnValue(
    isFirst ? null : (new EventTarget() as ServiceWorker),
  );
  keepOffline();
  const options = registerSW.mock.lastCall![0];
  options.onRegisteredSW("sw.js", registration);
  if (isTold) options.onNeedRefresh();
  vi.runAllTimers();
}

it("a new version is offered once, also where the browser says nothing about it", () => {
  register(waiting, { isTold: true });
  expect(toast).toHaveBeenCalledOnce();
  register(waiting);
  expect(toast).toHaveBeenCalledTimes(2);
});

it("the first version and none are not offered", () => {
  register(waiting, { isFirst: true });
  register({});
  expect(toast).not.toHaveBeenCalled();
});
