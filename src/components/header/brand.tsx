import { createUniqueId } from "solid-js";

/** `public/logo.svg`, cropped to the glyph and without its shadow; its white and grey parts in the colour of the text */
export function Logo() {
  const id = createUniqueId();
  const gradient = (name: string, from: string, to: string) => (
    <linearGradient id={`${id}-${name}`} x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color={from} />
      <stop offset="1" stop-color={to} />
    </linearGradient>
  );
  const colour = (name: string) => `url(#${id}-${name})`;
  return (
    <svg
      viewBox="76 86 360 360"
      class="size-7 shrink-0"
      fill="none"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <defs>
        {gradient("red", "#F04444", "#C81E1E")}
        {gradient("orange", "#FB923C", "#EA580C")}
        {gradient("blue", "#4C8DF6", "#1D4ED8")}
      </defs>
      <path
        d="M112 296H190C246 296 266 376 322 376H400"
        stroke="currentColor"
        stroke-width="20"
        opacity="0.6"
      />
      <path
        d="M112 176H190C246 176 266 256 322 256H400"
        stroke="currentColor"
        stroke-width="36"
      />
      <circle cx="112" cy="176" r="30" fill="currentColor" />
      <circle cx="400" cy="256" r="30" fill={colour("red")} />
      <circle cx="340" cy="202" r="22" fill={colour("blue")} />
      <circle
        cx="172"
        cy="342"
        r="16"
        stroke={colour("orange")}
        stroke-width="11"
      />
    </svg>
  );
}

export const Brand = () => (
  <>
    <Logo />
    {/* Where it shows, it stands beside the tabs and all the buttons. */}
    <span class="hidden text-base font-semibold min-[45rem]:inline">
      Bandkante
    </span>
  </>
);
