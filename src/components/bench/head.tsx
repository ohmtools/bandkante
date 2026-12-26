import { ChevronDown, Lamp } from "@lucide/solid";
import type { ComponentProps, JSX } from "@solidjs/web";
import { createMemo, For, Show } from "solid-js";

import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { isMirrored } from "~/lib/mirror";
import type { Values } from "~/lib/parameters";
import { materialAt } from "~/lib/physics/material";
import type { Material } from "~/lib/settings";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { BENCHES, type HeadControl, isThere } from "./benches";
import { Control } from "./control";
import { PhotonSketch } from "./photon-sketch";
import { useSimulation } from "./simulation";

/** What one dopes, and the light: above the device, or in the setup */
export function Head(props: { gate?: JSX.Element }) {
  const app = useApp();
  const { head } = BENCHES[useSimulation()];
  const values = () => app.settings() as Values;
  const dopes = ({ dopes, parameter }: HeadControl) => {
    if (!dopes || !isThere(parameter, values())) return undefined;
    if (!isMirrored(app.settings())) return dopes;
    return dopes === "n" ? "p" : "n";
  };
  const hasLamp = head.some(({ title }) => title === "lamp");
  return (
    <div
      data-setup=""
      class={[
        "bench-head grid content-center items-center gap-4 short:content-start",
        hasLamp
          ? "compact:grid-cols-[1fr_0.7fr_1fr] short:grid-cols-1"
          : "compact:auto-cols-fr compact:grid-flow-col short:grid-flow-row",
      ]}
    >
      <For each={head}>
        {(control, i) => (
          <>
            <Show when={i() === 1}>{props.gate}</Show>
            <Control
              parameter={control.parameter}
              swatch={dopes(control)}
              isIdle={!isThere(control.parameter, values())}
              title={control.title && TITLES[control.title]}
              // The light is a share, not a flux.
              hasSymbol={control.title !== "lamp"}
            />
          </>
        )}
      </For>
    </div>
  );
}

const TitleButton = (props: ComponentProps<"button">) => (
  <button
    type="button"
    {...props}
    class="flex shrink-0 cursor-pointer items-center gap-1 rounded-sm font-medium whitespace-nowrap outline-none focus-visible:ring-3 focus-visible:ring-ring/50 [&_svg]:size-3.5 [&_svg]:shrink-0"
  />
);

function Light() {
  const app = useApp();
  const material = createMemo(
    () => (app.settings() as Values).material as Material,
  );
  const T = createMemo(() => (app.settings() as Values).T as number);
  const isDirect = () => ["GaAs", "GaN", "AlN"].includes(material());
  const Wg = createMemo(
    () => materialAt(material(), T(), app.constants.all()).Wg,
  );
  return (
    <PopupPopover
      title={text("photonEnergy")}
      class="compact:w-80"
      trigger={(trigger) => (
        <TitleButton
          {...trigger}
          aria-label={`${text("light")}, ${text("photonEnergy")}`}
        >
          <Lamp />
          <span class="flex items-center gap-1 @max-[8.5rem]:hidden">
            {text("light")}
            <ChevronDown class="text-muted-foreground" />
          </span>
        </TitleButton>
      )}
    >
      <Control parameter="hnu" />
      <PhotonSketch
        isDirect={isDirect()}
        isStrongEnough={((app.settings() as Values).hnu as number) >= Wg()}
      />
      <p class="text-sm text-muted-foreground">
        {text(isDirect() ? "photonHintDirect" : "photonHintIndirect")}
      </p>
    </PopupPopover>
  );
}

function Contact() {
  const app = useApp();
  const name = () =>
    (app.settings() as Values).metal ? text("metal") : text("pRegion");
  return (
    <PopupMenu
      title={text("contactChoose")}
      align="start"
      trigger={(trigger) => (
        <TitleButton {...trigger}>
          {name()}
          <ChevronDown class="text-muted-foreground" />
        </TitleButton>
      )}
    >
      <PopupChoice
        value={(app.settings() as Values).metal ? "metal" : "pRegion"}
        onValueChange={(value: string) =>
          app.change({ metal: value === "metal" })
        }
      >
        <PopupOption value="pRegion">{text("pRegion")}</PopupOption>
        <PopupOption value="metal">{text("metal")}</PopupOption>
      </PopupChoice>
    </PopupMenu>
  );
}

const TITLES = { lamp: Light, contact: Contact };
