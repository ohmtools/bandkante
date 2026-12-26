import { afterEach, expect, it, vi } from "vitest";

import { DEFAULTS } from "~/lib/constants";
import { DEVICES, solved } from "~/lib/devices";
import { INITIAL } from "~/lib/parameters";

import { atRest, changeOf } from "./change";

afterEach(() => vi.restoreAllMocks());

it("of all changes of a dragged slider only the one that is shown computes a process", () => {
  const begin = vi.spyOn(DEVICES.junction, "begin");
  const settings = INITIAL.junction;
  let change = atRest(solved("junction", settings, DEFAULTS));
  for (const U of [0.1, 0.2, 0.3, 0.4, 0.5])
    ({ change } = changeOf(change, 0, { ...settings, U }, DEFAULTS));
  expect(begin).not.toHaveBeenCalled();
  for (const t of [0.1, 0.2, 0.3]) change.at(t * change.tau);
  expect(begin).toHaveBeenCalledTimes(1);
});
