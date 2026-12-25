import { Show } from "solid-js";

/** The bands over k, and the way of an electron that a photon lifts */
export const PhotonSketch = (props: {
  isDirect: boolean;
  isStrongEnough: boolean;
}) => (
  <svg
    viewBox="0 0 240 80"
    class="h-20 w-full fill-none text-[10px]"
    aria-hidden="true"
  >
    <path
      d="M20 76Q120 36 220 76"
      class="stroke-muted-foreground"
      stroke-width="1.5"
    />
    <path
      d={
        props.isDirect
          ? "M20 2Q120 42 220 2"
          : "M20 7C90 7 130 22 172 22S214 14 226 2"
      }
      class="stroke-foreground"
      stroke-width="1.5"
    />
    <g class="fill-muted-foreground">
      <text x="2" y="12">
        W<tspan dy="2">L</tspan>
      </text>
      <text x="2" y="78">
        W<tspan dy="2">V</tspan>
      </text>
    </g>
    <path
      d="M120 55V24"
      class="stroke-warning"
      stroke-width="2"
      stroke-dasharray={props.isStrongEnough ? undefined : "4 3"}
    />
    <path d="m116 28 4-5 4 5" class="stroke-warning" stroke-width="2" />
    <Show when={!props.isDirect}>
      <path
        d="M124 22H168"
        class="stroke-warning"
        stroke-width="1.5"
        stroke-dasharray="3 3"
      />
    </Show>
  </svg>
);
