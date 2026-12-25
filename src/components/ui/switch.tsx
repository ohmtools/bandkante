// ohmtools/design: solid/src/components/ui/switch.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps } from "@solidjs/web";
import * as SwitchPrimitive from "@ui-sdk/solid/switch";
import { omit } from "solid-js";

import { cn } from "~/lib/utils";
type SwitchProps = Omit<
  ComponentProps<typeof SwitchPrimitive.Switch>,
  "class"
> & {
  class?: string;
};
/** For what works at once; what a form sends later is a `Checkbox`. */
const Switch = (props: SwitchProps) => {
  const rest = omit(props, "class", "children");
  return (
    <SwitchPrimitive.Switch
      {...rest}
      class={cn(
        "relative inline-flex h-5 w-8 shrink-0 items-center rounded-full border border-transparent p-px shadow-xs outline-none transition-colors after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-primary data-unchecked:bg-foreground/50 data-disabled:cursor-not-allowed data-disabled:opacity-50 group-has-disabled/field:opacity-50",
        props.class,
      )}
    >
      {/* Its border is what forced colours leave of it. */}
      <SwitchPrimitive.SwitchThumb class="pointer-events-none block size-4 rounded-full border border-transparent bg-background transition-transform data-checked:translate-x-3" />
    </SwitchPrimitive.Switch>
  );
};
export { Switch, type SwitchProps };
