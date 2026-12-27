import type { JSX } from "@solidjs/web";

import { SHADOW_DASHES, written } from "~/components/canvas/dashes";
import type { Colour } from "~/lib/shadows";

import "./dot.css";

const INKS: Readonly<Record<Colour, string>> = {
  grey: "text-ring",
  teal: "text-kind-tu-border",
  lime: "text-kind-wf-border",
  amber: "text-(--shadow-amber)",
  violet: "text-kind-s-border",
  blue: "text-kind-ue-border",
  orange: "text-kind-pr-border",
};

/** The colour of a shadow's lines */
export const Dot = (props: {
  colour: Colour;
  class: string;
  children?: JSX.Element;
}) => (
  <span
    class={[
      "grid shrink-0 bg-current forced-color-adjust-none place-items-center rounded-full",
      INKS[props.colour],
      props.class,
    ]}
  >
    {props.children}
  </span>
);

/** A piece of its lines, with their dashes */
export const LineOf = (props: { colour: Colour }) => (
  <svg
    aria-hidden="true"
    width="44"
    height="2"
    class={["shrink-0 forced-color-adjust-none", INKS[props.colour]]}
  >
    <path
      d="M0 1H44"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-dasharray={written(SHADOW_DASHES[props.colour])}
    />
  </svg>
);
