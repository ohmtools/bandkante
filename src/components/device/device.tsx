import { makeEventListener } from "@solid-primitives/event-listener";
import { createMemo, createSignal, Show } from "solid-js";

import { followPointer } from "~/components/bench/dragging";
import { Picture } from "~/components/canvas/picture";
import { Computed, Tex } from "~/components/formula";
import { setPointed } from "~/components/lens/pointed";
import { clamp } from "~/lib/clamp";
import type { State } from "~/lib/device";
import { shownQuantity } from "~/lib/formulas";
import { type Places, placesOf } from "~/lib/places";
import type { TextKey } from "~/lib/texts";
import { EFFECTS } from "~/lib/texts/effects";
import { cn } from "~/lib/utils";
import { useApp } from "~/state/app";
import { inLanguage, language, text } from "~/state/language";

import { cutAt, headOf } from "./cut";
import { lengthInBase } from "./diffusion";
import { drawDevice, drawOnDevice } from "./draw";
import { drawParticles } from "./particles";
import { drawThought } from "./thought";

import "./device.css";

const STEP = 0.01;
/** Around the middle of the lamp a press takes hold of it, at least on the whole of it: a share of the width, and px from the upper edge. */
const LAMP = { near: 0.04, high: 40 };

/** Three digits are finer than a pixel, and the link stays short. */
const rounded = (value: number) => Math.round(value * 1000) / 1000;
/** The lamp needs more of them: a depletion zone is drawn far too wide, and a pixel in it is a tiny part of the length. */
const nearlyExact = (value: number) => Number(value.toPrecision(9));

/** The device with its carriers. A press or the arrow keys say where the lens reads off. */
export function Device() {
  const app = useApp();
  const places = createMemo(() => placesOf(app.moment()));
  const title = createMemo(() => {
    const titles: Record<string, { title: { de: string; en: string } }> =
      EFFECTS[app.simulation()];
    return inLanguage(titles[app.effect()].title);
  });
  const head = createMemo(() => headOf(app.moment(), app.readHead()));
  const over = createMemo(() => ({
    state: app.moment(),
    head: head(),
    language: language(),
  }));
  /** Stands in place of the device */
  const thought = createMemo(() => {
    const [state, seconds] = [app.moment(), app.thought()];
    return state.simulation === "junction" && seconds !== null
      ? { state, seconds, time: app.clock.particles() }
      : null;
  });
  const label = () => `${text("effect")}: ${title()}`;
  let surface!: HTMLDivElement;
  let lamp!: HTMLDivElement;

  const moveHead = (u: number) =>
    app.simulation() === "mosfet"
      ? app.change({ cut: rounded(cutAt(u)) })
      : app.setReadHead(rounded(clamp(u)));
  const stepHead = (by: number) => {
    const settings = app.settings();
    if (settings.cut !== undefined)
      app.change({ cut: rounded(clamp(settings.cut + by)) });
    else moveHead((app.readHead() ?? 0.5) + by);
  };
  const moveLamp = (u: number, { regions, xOf } = places()) => {
    const share = xOf(clamp(u)) / regions.at(-1)!.to;
    app.change({ lamp: nearlyExact(clamp(share)) });
  };

  const stepLamp = (by: number) => {
    // What is shown may still be on its way to where the last step has led.
    const places = placesOf(app.steady());
    if (places.lamp !== null) moveLamp(places.lamp + by, places);
  };

  const placeOf = ({ clientX, clientY }: PointerEvent) => {
    const { left, top, width } = surface.getBoundingClientRect();
    return { u: (clientX - left) / width, y: clientY - top };
  };
  /** Where it is drawn: at the end of the device that is not its true place. */
  const isOnLamp = (event: PointerEvent) => {
    if (places().lamp === null || placeOf(event).y > LAMP.high) return false;
    const { left, width } = lamp.getBoundingClientRect();
    const near = Math.max(LAMP.near * surface.clientWidth, width / 2);
    return Math.abs(event.clientX - (left + width / 2)) <= near;
  };
  let move: (u: number) => void = moveHead;
  const pull = followPointer({
    onPress: (event) => {
      if (isOnLamp(event)) move = (u) => moveLamp(u);
      else {
        move = moveHead;
        moveHead(placeOf(event).u);
      }
    },
    onMove: (event) => move(placeOf(event).u),
  });
  const isOnSurface = ({ target }: Event) =>
    target instanceof Element &&
    surface.contains(target) &&
    !target.closest("button");

  const hint = () => {
    if (app.simulation() === "mosfet") return text("cutHint");
    const hint = text("readheadHint");
    return places().lamp === null ? hint : `${hint} ${text("lampHint")}`;
  };

  return (
    <div class="device relative size-full select-none">
      <Show
        when={thought()}
        fallback={
          <>
            <Picture shows={app.moment()} draw={drawDevice} />
            <Picture shows={app.particles()} draw={drawParticles} />
            <Picture label={label()} shows={over()} draw={drawOnDevice} />
          </>
        }
      >
        {(thought) => (
          <Picture label={label()} shows={thought()} draw={drawThought} />
        )}
      </Show>
      <div
        ref={surface}
        role="group"
        tabindex={0}
        aria-label={hint()}
        class="absolute inset-0 cursor-crosshair touch-none rounded-[10px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        onPointerDown={(event) => {
          if (isOnSurface(event)) pull.onPointerDown(event);
        }}
        onPointerMove={(event) => {
          if (event.pointerType === "mouse")
            setPointed(isOnSurface(event) ? clamp(placeOf(event).u) : null);
          pull.onPointerMove(event);
        }}
        onPointerLeave={() => setPointed(null)}
        onKeyDown={(event) => {
          const way = { ArrowLeft: -STEP, ArrowRight: STEP }[event.key];
          if (!way || event.target !== event.currentTarget) return;
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          event.preventDefault();
          setPointed(null);
          if (event.shiftKey) stepLamp(way);
          else stepHead(way);
        }}
      >
        <Show when={!thought()}>
          <Overlays
            title={title()}
            places={places()}
            head={app.simulation() === "mosfet" ? null : head()}
            lampRef={(element) => (lamp = element)}
            onRemove={() => {
              app.setReadHead(null);
              surface.focus();
            }}
          />
        </Show>
      </div>
    </div>
  );
}

const PILL =
  "rounded-full border border-solid border-border bg-background px-2 py-0.5 text-xs";

const LIGHT = {
  infrared: "lightColourInfrared",
  visible: "lightColour",
  ultraviolet: "lightColourUltraviolet",
} as const satisfies Record<string, TextKey>;

const colourOf = (state: State) =>
  state.simulation === "junction" ? state.colour : null;

/** WebKit ends the hover of a finger before the next tap finds the value, so a tap is remembered until one elsewhere. */
function DiffusionLength(props: { from: number; to: number }) {
  let arrow!: HTMLDivElement;
  const [isTapped, setTapped] = createSignal(false);
  makeEventListener(document, "pointerdown", ({ target }) => {
    if (!arrow.contains(target as Node)) setTapped(false);
  });
  return (
    <div
      ref={(element) => {
        arrow = element;
        // Not sooner, or the same tap would land on the value. iOS sends a click only to what listens itself.
        element.addEventListener("click", () => setTapped(true));
      }}
      class="device-length"
      data-tapped={isTapped() ? "" : undefined}
      style={{ "--u0": props.from, "--u1": props.to }}
    >
      <Computed
        quantity="Ln"
        hasSymbol
        class="rounded-sm border border-solid border-border bg-background px-1.5 text-xs"
      />
    </div>
  );
}

/** What stands on the device as text or takes presses */
function Overlays(props: {
  title: string;
  places: Places;
  head: number | null;
  lampRef: (lamp: HTMLDivElement) => void;
  onRemove: () => void;
}) {
  const app = useApp();
  const isMosfet = () => app.simulation() === "mosfet";
  const wavelength = () => {
    const state = app.numbers();
    const colour = colourOf(state);
    return (
      colour &&
      text(LIGHT[colour], { length: shownQuantity(state, "lambda").value })
    );
  };
  const base = createMemo(() => {
    const state = app.numbers();
    return state.simulation === "bipolar"
      ? lengthInBase(state, placesOf(state))
      : null;
  });
  return (
    <>
      <div
        aria-hidden="true"
        class={cn(
          "device-effect pointer-events-none flex h-6 items-center gap-1.5 rounded-full border bg-background px-2.5 text-xs font-medium whitespace-nowrap",
          isMosfet() ? "bottom-2" : "top-2",
        )}
        style={{ "--u": props.places.effect }}
      >
        <span class="size-2 rounded-full bg-red forced-color-adjust-none" />
        {props.title}
      </div>
      <Show when={props.places.lamp !== null}>
        <div
          ref={props.lampRef}
          role="img"
          aria-label={text("lamp")}
          class="device-lamp pointer-events-none h-2 w-8 rounded-b-md bg-warning/70 forced-color-adjust-none"
          style={{ "--u": props.places.lamp! }}
        />
      </Show>
      <Show when={wavelength()}>
        <div class="device-at bottom-2" style={{ "--u": props.places.effect }}>
          <Computed quantity="lambda" hasSymbol class={PILL}>
            {wavelength()}
          </Computed>
        </div>
      </Show>
      <Show when={isMosfet()}>
        <div
          class={cn(
            PILL,
            "absolute top-1 left-1/2 flex -translate-x-1/2 items-center gap-1.5",
          )}
        >
          <span aria-hidden="true">
            <Tex tex={shownQuantity(app.numbers(), "Eox").tex} />
          </span>
          <Computed quantity="Eox" />
        </div>
      </Show>
      <Show when={base()}>
        {(base) => <DiffusionLength from={base().u0} to={base().u1} />}
      </Show>
      <Show when={props.head !== null}>
        <button
          type="button"
          aria-label={text("readheadRemove")}
          class="device-at -top-[7px] grid size-6 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          style={{ "--u": props.head! }}
          onClick={() => props.onRemove()}
        >
          <span class="size-2.5 rounded-full bg-red" />
        </button>
      </Show>
    </>
  );
}
