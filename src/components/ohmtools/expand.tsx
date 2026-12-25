// ohmtools/design: solid/src/components/ohmtools/expand.tsx (copied by `ohmtools-design add`, do not edit)
import { ChevronDown } from "@lucide/solid";
import type { JSX } from "@solidjs/web";
import {
  Collapsible,
  CollapsiblePanel,
  CollapsibleTrigger,
} from "@ui-sdk/solid/collapsible";
import { Button } from "~/components/ui/button";

/** Extra information that unfolds in its place, below its button, and blocks nothing */
export function Expand(props: {
  title: string;
  icon?: JSX.Element;
  defaultOpen?: boolean;
  children: JSX.Element;
}) {
  return (
    <Collapsible
      defaultOpen={props.defaultOpen}
      class="flex w-full flex-col items-start"
    >
      <CollapsibleTrigger
        render={(part) => (
          <Button
            {...part}
            variant="ghost"
            class="group -ml-2.5 text-muted-foreground"
          />
        )}
      >
        {props.icon}
        {props.title}
        <ChevronDown class="transition-transform duration-(--duration-out) ease-move group-aria-expanded:rotate-180" />
      </CollapsibleTrigger>
      <CollapsiblePanel class="w-full pt-2 transition-[opacity,translate] duration-(--duration-in) ease-move data-ending-style:hidden data-starting-style:-translate-y-2 data-starting-style:opacity-0">
        {props.children}
      </CollapsiblePanel>
    </Collapsible>
  );
}
