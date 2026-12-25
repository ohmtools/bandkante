import type { JSX } from "@solidjs/web";

import type { Colour } from "~/lib/shadows";

import "./dot.css";

const FILLS: Readonly<Record<Colour, string>> = {
  grey: "bg-ring",
  teal: "bg-kind-tu-border",
  lime: "bg-kind-wf-border",
  amber: "bg-(--shadow-amber)",
  violet: "bg-kind-s-border",
  blue: "bg-kind-ue-border",
  orange: "bg-kind-pr-border",
};

/** The colour of a shadow's lines */
export const Dot = (props: {
  colour: Colour;
  class: string;
  children?: JSX.Element;
}) => (
  <span
    class={[
      "grid shrink-0 forced-color-adjust-none place-items-center rounded-full",
      FILLS[props.colour],
      props.class,
    ]}
  >
    {props.children}
  </span>
);
