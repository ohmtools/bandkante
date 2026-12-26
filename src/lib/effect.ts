import type { Run } from "~/lib/time";

/** What the device shows, by its key in `EFFECTS`: the case of the settings, or the charge that delays it */
export const effectOf = ({ change, t }: Run): string =>
  change.storage === undefined || change.hasEnded(t)
    ? change.end.case
    : "storage";
