import { createRoot, createSignal } from "solid-js";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { now, wait } from "~/state/testing";

import { whileHeld } from "./held";

beforeEach(
  () => void vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }),
);
afterEach(() => void vi.useRealTimers());

const press = { button: 0 } as PointerEvent;

function button() {
  let steps = 0;
  const [place, setPlace] = createSignal("bench");
  const [held, dispose] = createRoot((dispose) => [
    whileHeld(() => steps++, place),
    dispose,
  ]);
  now(() => {});
  return { ...held, dispose, setPlace, steps: () => steps };
}

test("a held button acts at once, after a longer pause again, and then evenly", () => {
  const held = button();
  held.onPointerDown(press);
  expect(held.steps()).toBe(1);
  wait(419);
  expect(held.steps()).toBe(1);
  wait(1);
  expect(held.steps()).toBe(2);
  wait(90);
  expect(held.steps()).toBe(3);
  wait(900);
  expect(held.steps()).toBe(13);
  held.onPointerUp();
  wait(5000);
  expect(held.steps()).toBe(13);
  held.onPointerDown(press);
  wait(419);
  expect(held.steps()).toBe(14);
  held.dispose();
});

test("nothing acts any more once the button is gone or stands elsewhere", () => {
  const gone = button();
  gone.onPointerDown(press);
  gone.dispose();
  const moved = button();
  moved.onPointerDown(press);
  now(() => moved.setPlace("header"));
  wait(5000);
  expect([gone.steps(), moved.steps()]).toEqual([1, 1]);
  moved.dispose();
});

test("a key acts once, and a pointer not a second time at its click", () => {
  const held = button();
  held.onClick({ detail: 0 } as MouseEvent);
  expect(held.steps()).toBe(1);
  held.onPointerDown(press);
  held.onPointerUp();
  held.onClick({ detail: 1 } as MouseEvent);
  held.onPointerDown({ button: 2 } as PointerEvent);
  expect(held.steps()).toBe(2);
  held.dispose();
});
