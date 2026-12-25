// ohmtools/design: solid/src/components/ohmtools/popup-question.tsx (copied by `ohmtools-design add`, do not edit)
import { type ComponentProps, Dynamic } from "@solidjs/web";
import { late } from "~/lib/ohmtools/late";
import { LatePlace } from "./late-place";

type Parts = typeof import("./popup-question-parts");
const parts = late(() => import("./popup-question-parts"));

/** Asks before something that cannot be undone. */
export const PopupQuestion = (
  props: ComponentProps<Parts["PopupQuestion"]>,
) => (
  <LatePlace>
    <Dynamic component={parts()?.PopupQuestion} {...props} />
  </LatePlace>
);
