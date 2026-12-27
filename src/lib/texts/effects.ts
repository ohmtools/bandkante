import type { Both } from "~/lib/language";
import { isMirrored } from "~/lib/mirror";
import type { Settings } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import data from "./effects.json";
import type { Reference } from "./references";

/** What a device can show. Without `id` it is no step of the guide. */
export interface Effect extends Reference {
  /** Its number: "K3.3" */
  id?: string;
  kind?: "case" | "hint" | "process" | "chart";
  title: Both;
  text: Both;
  /** For holes in the place of electrons */
  mirrored?: Both;
}

export const EFFECTS = data as Readonly<
  Record<Simulation, Readonly<Record<string, Effect>>>
>;

/** In the crystal the majorities decide, else the type of the transistor. */
const isOfHoles = (settings: Settings) =>
  isMirrored(settings) ||
  (settings.length !== undefined && settings.NA > settings.ND);

/** The text of an effect as it is seen with these settings; the guide always has `text`. */
export const textOf = ({ text, mirrored }: Effect, settings: Settings): Both =>
  (isOfHoles(settings) && mirrored) || text;
