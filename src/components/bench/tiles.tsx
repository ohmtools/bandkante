import { type ComponentProps, Dynamic } from "@solidjs/web";
import { type Component, For, omit } from "solid-js";

import {
  PopupChoice,
  PopupMenu,
  PopupOption,
} from "~/components/ohmtools/popup-menu";
import { PopupPopover } from "~/components/ohmtools/popup-popover";
import { writtenChoice } from "~/lib/names";
import { entryOf, type Values } from "~/lib/parameters";
import type { Material, SettingsOf } from "~/lib/settings";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

import { type Bench, BENCHES } from "./benches";
import { Control } from "./control";
import { createParameter } from "./parameter";
import { useSimulation } from "./simulation";

/** Material, type and what else one picks for the whole device */
export const Tiles = () => (
  <div class="grid grid-cols-[1fr_1fr] gap-2 wide:grid-cols-1 short:grid-cols-[1fr_1fr]">
    <For each={BENCHES[useSimulation()].tiles}>
      {(tile) => <Dynamic component={TILES[tile]} />}
    </For>
  </div>
);

/** A value over its label, which opens something or switches */
const Tile = (
  props: ComponentProps<"button"> & {
    value: string;
    label: string;
    name: string;
    isNumber?: boolean;
  },
) => (
  <button
    type="button"
    {...omit(props, "value", "label", "name", "isNumber")}
    aria-label={props.name}
    class="flex min-h-14 min-w-21 cursor-pointer flex-col items-center justify-center rounded-md border px-1 outline-none hover:bg-accent focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
  >
    <span
      class={[
        "text-sm leading-tight font-medium",
        props.isNumber && "font-mono",
      ]}
    >
      {props.value}
    </span>
    <span class="text-xs text-muted-foreground">{props.label}</span>
  </button>
);

function MaterialTile() {
  const app = useApp();
  const simulation = useSimulation();
  const material = () => (app.settings() as Values).material as Material;
  return (
    <PopupMenu
      title={text("materialChoose")}
      trigger={(trigger) => (
        <Tile
          {...trigger}
          value={writtenChoice(material())}
          label={text("material")}
          name={`${writtenChoice(material())} ${text("material")}, ${text("materialChoose")}`}
        />
      )}
    >
      <PopupChoice
        value={material()}
        onValueChange={(material) =>
          app.change({ material: material as Material })
        }
      >
        <For each={entryOf(simulation, "material").choices as string[]}>
          {(one) => <PopupOption value={one}>{writtenChoice(one)}</PopupOption>}
        </For>
      </PopupChoice>
    </PopupMenu>
  );
}

type Type = SettingsOf["bipolar" | "mosfet"]["type"];
const OTHER = { npn: "pnp", pnp: "npn", nfet: "pfet", pfet: "nfet" } as const;

function TypeTile() {
  const app = useApp();
  const type = () => (app.settings() as Values).type as Type;
  return (
    <Tile
      value={writtenChoice(type())}
      label={text("type")}
      name={`${text("type")}: ${writtenChoice(type())}`}
      onClick={() => app.change({ type: OTHER[type()] })}
    />
  );
}

/** One parameter behind a tile, with a word about what it does */
function SliderTile(props: {
  parameter: "tau0" | "NK";
  label: "lifetime" | "channelShort";
  title: "recombinationCentres" | "channelDoping";
  hint: "lifetimeHint" | "channelDopingHint";
  name: string;
}) {
  const shown = createParameter(() => props.parameter);
  return (
    <PopupPopover
      title={text(props.title)}
      side="right"
      align="start"
      trigger={(trigger) => (
        <Tile
          {...trigger}
          value={shown.written()}
          isNumber={/^\d/.test(shown.written())}
          label={text(props.label)}
          name={`${shown.written()} ${props.name}`}
        />
      )}
    >
      <Control parameter={props.parameter} />
      <p class="text-sm text-muted-foreground">{text(props.hint)}</p>
    </PopupPopover>
  );
}

const LifetimeTile = () => (
  <SliderTile
    parameter="tau0"
    label="lifetime"
    title="recombinationCentres"
    hint="lifetimeHint"
    name={`${text("lifetime")}, ${text("recombinationCentres")}`}
  />
);

const ChannelTile = () => (
  <SliderTile
    parameter="NK"
    label="channelShort"
    title="channelDoping"
    hint="channelDopingHint"
    name={text("channelDoping")}
  />
);

const TILES: Record<Bench["tiles"][number], Component> = {
  material: MaterialTile,
  type: TypeTile,
  tau0: LifetimeTile,
  NK: ChannelTile,
};
