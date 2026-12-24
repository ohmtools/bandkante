// ohmtools/design: shadcn/src/lib/ohmtools/scrim.ts (copied by `ohmtools-design add`, do not edit)
import { createContext, use } from "react";

// What lies under a popup from here. `dimmed`: a scrim, its own is clear and only takes the press
// beside it. `plain`: none, though Base UI takes the popup for one inside another.
// Any at all needs `forceRender`: Base UI leaves out the scrim of a dialog in a dialog, and the
// press beside it did nothing.
export type Scrim = "dimmed" | "plain" | undefined;

export const ScrimContext = createContext<Scrim>(undefined);

export const useScrim = () => use(ScrimContext);
