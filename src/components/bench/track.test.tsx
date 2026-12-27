import { beforeEach, expect, test, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import { renderInApp } from "~/components/testing";
import type { Parameter, Values } from "~/lib/parameters";
import { placesOf } from "~/lib/places";
import type { Simulation } from "~/lib/settings";
import { useApp } from "~/state/app";
import { now } from "~/state/testing";

import { Handles } from "./handles";
import { ParameterTrack } from "./parameter";
import { SimulationContext } from "./simulation";
import { Source } from "./sources";

// A toast at a limit has no host here, and says so on the console a test later.
vi.mock(import("~/state/tell"));

beforeEach(() => page.viewport(1440, 900));

const slider = (name: string) =>
  page.getByRole("slider", { name, exact: true });

const renderTrack = (
  hash: string,
  parameter: Parameter,
  isVertical?: boolean,
) =>
  renderInApp(hash, () => (
    <SimulationContext value={/sim=(\w+)/.exec(hash)![1] as Simulation}>
      <div style={{ width: "316px", height: "316px" }}>
        <ParameterTrack parameter={parameter} isVertical={isVertical} />
      </div>
    </SimulationContext>
  ));

/** A finger or a mouse on an element, `at` px from its left and lower edge */
function pointerOn(element: Element, pointerId = 1) {
  const { left, bottom } = element.getBoundingClientRect();
  const { setPointerCapture, hasPointerCapture } = Element.prototype;
  const captured = new Set<number>();
  element.setPointerCapture = (id) => void captured.add(id);
  element.hasPointerCapture = (id) => captured.has(id);
  const send =
    (type: string, button: number) =>
    (at: number, up = 14) =>
      now(() =>
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            pointerId,
            button,
            clientX: left + at,
            clientY: bottom - up,
          }),
        ),
      );
  return {
    press: send("pointerdown", 0),
    move: send("pointermove", -1),
    pressRight: send("pointerdown", 2),
    captured,
    letGo() {
      captured.clear();
      Object.assign(element, { setPointerCapture, hasPointerCapture });
    },
  };
}

test("a press takes the slider there, a drag goes along and stops at the ends", () => {
  const app = renderTrack("#sim=junction&U=0", "U");
  const U = () => (app.settings() as Values).U;
  const pointer = pointerOn(slider("Spannung").element());
  pointer.press(8 + 150);
  expect(U()).toBe(0);
  pointer.move(316 + 50);
  expect(U()).toBe(1);
  pointer.move(-50);
  expect(U()).toBe(-16);
  pointer.letGo();
  pointer.move(158);
  expect(U(), "let go").toBe(-16);
  pointer.pressRight(158);
  expect(U(), "another button").toBe(-16);
});

test("a second finger changes nothing as long as the first one is there", () => {
  const app = renderTrack("#sim=junction&U=0", "U");
  const element = slider("Spannung").element();
  const first = pointerOn(element);
  first.press(308);
  const send = (type: string) =>
    now(() =>
      element.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerId: 2, button: 0 }),
      ),
    );
  send("pointerdown");
  send("pointermove");
  expect((app.settings() as Values).U).toBe(1);
});

test("every finger counts, also one that WebKit has captured before its press, with the id of the last one", () => {
  const app = renderTrack("#sim=junction&U=0", "U");
  const { press, captured } = pointerOn(slider("Spannung").element());
  for (const [at, U] of [
    [308, 1],
    [8, -16],
    [158, 0],
  ]) {
    captured.add(1);
    press(at);
    expect((app.settings() as Values).U).toBe(U);
    captured.clear();
  }
});

test("a vertical track has its lowest value below", () => {
  const app = renderTrack("#sim=junction", "T", true);
  const pointer = pointerOn(slider("Temperatur").element());
  pointer.press(14, 8);
  expect(app.settings().T).toBe(250);
  pointer.move(14, 308);
  expect(app.settings().T).toBe(450);
  expect(slider("Temperatur").element()).toHaveAttribute(
    "aria-orientation",
    "vertical",
  );
});

test("a slider says its place in percent and its value with the unit", async () => {
  const app = renderTrack("#sim=junction&U=0.5", "U");
  const it = slider("Spannung").element();
  expect(it).toHaveAttribute("aria-valuetext", "500 mV");
  now(() => app.change({ U: 1 }));
  expect(it).toHaveAttribute("aria-valuenow", "100");
  expect(it).toHaveAttribute("aria-valuetext", "1,00 V");
});

test("a mark takes the slider to where something begins, and stands beside it in the document", async () => {
  const app = renderTrack("#sim=junction&U=0", "U");
  const mark = page.getByRole("button", {
    name: "Beginn der starken Injektion: Regler dorthin setzen",
  });
  expect(slider("Spannung").element().contains(mark.element())).toBe(false);
  await userEvent.click(mark);
  const { U } = app.settings() as Values;
  expect(U).toBeGreaterThan(0.3);
  const thumb = slider("Spannung").element().getBoundingClientRect();
  const { left, width } = mark.element().getBoundingClientRect();
  const place = Number(slider("Spannung").element().ariaValueNow) / 100;
  expect((left + width / 2 - thumb.left - 8) / 300).toBeCloseTo(place, 1);
});

test("marks that are close to each other share the room between them", async () => {
  await page.viewport(360, 740);
  renderInApp("#sim=junction", () => (
    <SimulationContext value="junction">
      <div style={{ width: "120px" }}>
        <ParameterTrack parameter="U" />
      </div>
    </SimulationContext>
  ));
  const [one, other] = page
    .getByRole("button")
    .elements()
    .map((mark) => mark.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  expect(other.left).toBeGreaterThanOrEqual(one.right - 0.5);
});

test("no mark stands for what lies beyond the track", () => {
  const app = renderTrack("#sim=mosfet&UGS=1", "UGS");
  const marks = () => page.getByRole("button").elements().length;
  expect(marks()).toBe(1);
  now(() => app.change({ NA: 5e18, dox: 2e-6 }));
  expect(marks()).toBe(0);
});

function BaseWidth() {
  const app = useApp();
  return (
    <SimulationContext value="bipolar">
      <div style={{ width: "500px" }}>
        <ParameterTrack parameter="WB" />
        <div style={{ position: "relative", height: "200px" }}>
          <Handles regions={placesOf(app.moment()).regions} />
        </div>
      </div>
    </SimulationContext>
  );
}

test("a key takes a handle to exactly the value it takes the slider to", async () => {
  const app = renderInApp("#sim=bipolar", () => <BaseWidth />);
  const WB = () => (app.settings() as Values).WB as number;
  const track = slider("Weite der Basis");
  const handle = slider("Weite der Basis ziehen");
  const width = track.element().getBoundingClientRect().width;
  for (const place of [0, 0.03, 0.5, 0.5037, 1])
    for (const key of [
      "ArrowRight",
      "ArrowUp",
      "ArrowLeft",
      "ArrowDown",
      "PageUp",
      "PageDown",
      "Home",
      "End",
    ]) {
      const pointer = pointerOn(track.element());
      pointer.press(8 + place * (width - 16));
      pointer.letGo();
      const before = WB();
      const reached = [track, handle].map((one) => {
        now(() => app.change({ WB: before }));
        const event = new KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
        });
        now(() => one.element().dispatchEvent(event));
        expect(event.defaultPrevented).toBe(true);
        return WB();
      });
      expect(reached[0], `${key} at ${place}`).toBe(reached[1]);
    }
});

test("Tab and keys with Alt, Ctrl or ⌘ are not for a slider", () => {
  const app = renderInApp("#sim=bipolar", () => <BaseWidth />);
  const before = app.settings();
  for (const name of ["Weite der Basis", "Weite der Basis ziehen"])
    for (const init of [
      { key: "Tab" },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowRight", ctrlKey: true },
      { key: "ArrowRight", metaKey: true },
    ]) {
      const event = new KeyboardEvent("keydown", {
        ...init,
        bubbles: true,
        cancelable: true,
      });
      now(() => slider(name).element().dispatchEvent(event));
      expect(event.defaultPrevented).toBe(false);
    }
  expect(app.settings()).toEqual(before);
});

test("the plus stands where the voltage is positive, for U_CE and U_DS on the right", async () => {
  const signs = () =>
    [...document.querySelectorAll("span")]
      .map((span) => span.textContent)
      .filter((text) => text === "+" || text === "−")
      .join("");
  const app = renderInApp("#sim=bipolar&UBE=0.6&UCE=5", () => (
    <SimulationContext value="bipolar">
      <Source parameter="UBE" hasSigns />
      <Source parameter="UCE" hasSigns />
      <Source parameter="UCE" hasSigns={false} />
    </SimulationContext>
  ));
  expect(signs()).toBe("+−" + "−+");
  now(() => app.change({ UBE: -1, UCE: -1 }));
  expect(signs()).toBe("−+" + "+−");
  now(() => app.change({ UBE: 0, UCE: 0 }));
  expect(signs()).toBe("+−" + "−+");
});

test("the thumb stays under the pointer with a larger font of the browser: pressing its centre changes nothing", async () => {
  document.documentElement.style.fontSize = "24px";
  try {
    await renderTrack("#sim=junction&U=-10", "U");
    const track = slider("Spannung").element();
    const before = track.getAttribute("aria-valuetext");
    const thumb = track.firstElementChild!.lastElementChild!;
    const { left, width } = thumb.getBoundingClientRect();
    const pointer = pointerOn(track);
    pointer.press(left + width / 2 - track.getBoundingClientRect().left);
    pointer.letGo();
    expect(track.getAttribute("aria-valuetext")).toBe(before);
  } finally {
    document.documentElement.style.fontSize = "";
  }
});
