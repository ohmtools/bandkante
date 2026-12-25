import { afterEach, beforeEach, vi } from "vitest";

/** Frames that come only when the test says so, at the time it says */
export function framesByHand() {
  const waiting = new Map<number, FrameRequestCallback>();
  let id = 0;
  beforeEach(() => {
    waiting.clear();
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => {
      waiting.set(++id, frame);
      return id;
    });
    vi.stubGlobal("cancelAnimationFrame", (cancelled: number) =>
      waiting.delete(cancelled),
    );
    vi.spyOn(performance, "now").mockReturnValue(1000);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  return {
    run(now: number) {
      const frames = [...waiting.values()];
      waiting.clear();
      for (const frame of frames) frame(now);
    },
    areWaited: () => waiting.size > 0,
  };
}
