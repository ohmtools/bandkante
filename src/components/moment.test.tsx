import { expect, test } from "vitest";

import { renderInApp } from "~/components/testing";
import { now } from "~/state/testing";

import { Device } from "./device/device";
import { Lens } from "./lens/lens";

test.each([
  ["device", Device, "#sim=junction&U=0.6"],
  ["lens", Lens, "#sim=junction&U=0.6&lens=densities"],
] as const)(
  "the %s shows a process at its moment, not its end",
  async (_, Shown, hash) => {
    const app = renderInApp(hash, () => (
      <div style={{ width: "900px", height: "240px" }}>
        <Shown />
      </div>
    ));
    // Below the particles, which move at any rate
    const picture = () => document.querySelector("canvas")!.toDataURL();
    now(app.clock.toggle);
    now(() => app.change({ U: -5 }));
    for (let i = 0; i < 3; i++) {
      const last = picture();
      now(() => app.clock.step(1));
      await expect.poll(picture, { timeout: 2000 }).not.toBe(last);
    }
  },
);
