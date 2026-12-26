// ohmtools/design: solid/src/components/ui/slider.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps } from "@solidjs/web";
import * as SliderPrimitive from "@ui-sdk/solid/slider";
import { omit } from "solid-js";

import { cn } from "~/lib/utils";

type SliderProps = Omit<
  ComponentProps<typeof SliderPrimitive.Slider<number>>,
  "class" | "children" | "format" | "aria-label"
> & {
  "aria-label": string;
  class?: string;
  /** What a value means, spoken: "t = 0.5 T", never a bare number */
  format: (value: number) => string;
};

/** Not in a `Field`: there UI SDK (beta.26) makes it anew with every value, and the focus is lost. */
const Slider = (props: SliderProps) => {
  const rest = omit(props, "aria-label");
  return (
    <SliderPrimitive.Slider<number>
      thumbAlignment="edge"
      {...rest}
      class={cn("w-full", props.class)}
    >
      <SliderPrimitive.SliderControl class="relative flex w-full touch-none items-center select-none data-disabled:opacity-50">
        <SliderPrimitive.SliderTrack class="rounded-full bg-muted h-1.5 w-full relative grow select-none forced-colors:outline">
          <SliderPrimitive.SliderIndicator class="bg-primary h-full rounded-full" />
          <SliderPrimitive.SliderThumb
            aria-label={props["aria-label"]}
            class="size-4 rounded-full border border-primary bg-white shadow-sm ring-ring/50 transition-[color,box-shadow] hover:ring-4 has-[:focus-visible]:ring-4 has-[:focus-visible]:outline-hidden block shrink-0 select-none"
          />
        </SliderPrimitive.SliderTrack>
      </SliderPrimitive.SliderControl>
    </SliderPrimitive.Slider>
  );
};

export { Slider, type SliderProps };
