import { ChevronDown } from "@lucide/solid";

import { ChoiceMenu, type ChoiceOf } from "~/components/choice-menu";
import { Subscripted } from "~/components/formula";
import { Button } from "~/components/ui/button";
import { withoutSubscripts } from "~/lib/subscripts";

/** A button that says what is chosen and opens a menu with the others */
export const Choice = <T,>(
  props: ChoiceOf<T> & {
    title: string;
    variant: "ghost" | "outline";
    class?: string;
  },
) => (
  <ChoiceMenu
    title={props.title}
    options={props.options}
    value={props.value}
    onValueChange={props.onValueChange}
    written={props.written}
    trigger={(trigger) => (
      <Button
        {...trigger}
        aria-label={`${props.title}: ${withoutSubscripts(props.written(props.value))}`}
        variant={props.variant}
        class={props.class}
      >
        <Subscripted text={props.written(props.value)} />
        <ChevronDown data-icon="inline-end" class="text-muted-foreground" />
      </Button>
    )}
  />
);
