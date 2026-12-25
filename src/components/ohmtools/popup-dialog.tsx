// ohmtools/design: solid/src/components/ohmtools/popup-dialog.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps, Dynamic } from "@solidjs/web";
import { late } from "~/lib/ohmtools/late";
import { LatePlace } from "./late-place";

type Parts = typeof import("./popup-dialog-parts");
const parts = late(() => import("./popup-dialog-parts"));

/** A task with an end: what is put in counts only with the main button. */
export const PopupDialog = (props: ComponentProps<Parts["PopupDialog"]>) => (
  <LatePlace>
    <Dynamic component={parts()?.PopupDialog} {...props} />
  </LatePlace>
);
