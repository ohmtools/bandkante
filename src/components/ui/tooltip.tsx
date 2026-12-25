// ohmtools/design: solid/src/components/ui/tooltip.tsx (copied by `ohmtools-design add`, do not edit)
import type { ComponentProps } from "@solidjs/web";
import * as TooltipPrimitive from "@ui-sdk/solid/tooltip";
import { omit } from "solid-js";
import { cn } from "~/lib/utils";

/** Names an icon button, under the mouse and with the keyboard, never under a finger. */
const Tooltip = (props: ComponentProps<typeof TooltipPrimitive.Tooltip>) => (
  <TooltipPrimitive.Tooltip delay={0} {...props} />
);

const TooltipTrigger = TooltipPrimitive.TooltipTrigger;

type TooltipContentProps = Omit<
  ComponentProps<typeof TooltipPrimitive.TooltipContent>,
  "class"
> & {
  class?: string;
};

const TooltipContent = (props: TooltipContentProps) => {
  const others = omit(props, "class", "children");
  return (
    <TooltipPrimitive.TooltipContent
      sideOffset={4}
      {...others}
      class={cn(
        "w-fit max-w-xs origin-(--transform-origin) rounded-md border-0 bg-foreground px-3 py-1.5 text-xs text-background transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-ending-style:opacity-0 data-starting-style:scale-95 data-starting-style:opacity-0",
        props.class,
      )}
    >
      {props.children}
      <TooltipPrimitive.TooltipArrow class="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=bottom]:-top-0.75 data-[side=left]:-right-0.75 data-[side=right]:-left-0.75 data-[side=top]:-bottom-0.75" />
    </TooltipPrimitive.TooltipContent>
  );
};

export { Tooltip, TooltipContent, TooltipTrigger };
