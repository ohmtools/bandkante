import type { JSX } from "@solidjs/web";

import { cn } from "~/lib/utils";

/** Shows all of its text or nothing of it: what does not fit wraps into a second line, out of sight. */
export const Whole = (props: { class?: string; children: JSX.Element }) => (
  <span class={cn("flex h-[1lh] min-w-0 flex-wrap overflow-clip", props.class)}>
    <span class="h-[1lh]" />
    <span class="whitespace-nowrap">{props.children}</span>
  </span>
);
