// ohmtools/design: solid/src/components/ohmtools/icon-button-tip.tsx (copied by `ohmtools-design add`, do not edit)
import { omit } from "solid-js";
import type { ButtonProps } from "~/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";

/** Hands over what makes the button the trigger */
export function Tip(
  props: Omit<ButtonProps, "variant" | "size" | "style"> & {
    tip: string;
    renderTrigger: (trigger: ButtonProps) => undefined;
  },
) {
  const button = omit(props, "tip", "renderTrigger");
  return (
    <Tooltip>
      <TooltipTrigger {...button} render={props.renderTrigger} />
      <TooltipContent>{props.tip}</TooltipContent>
    </Tooltip>
  );
}
