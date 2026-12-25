import { Button } from "~/components/ui/button";
import { PANELS } from "~/lib/storage";
import { useApp } from "~/state/app";
import { text } from "~/state/language";

const NAMES = { measure: "measurement", map: "map", guide: "guide" } as const;

/** Stands in until the header is there. */
export function HeaderActions() {
  const { panels } = useApp();
  return PANELS.map((panel) => (
    <Button variant="ghost" size="sm" {...panels.button(panel)}>
      {text(NAMES[panel])}
    </Button>
  ));
}
