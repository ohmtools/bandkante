import { type Accessor, createMemo } from "solid-js";

import { warningsOf } from "~/lib/assumptions";
import { type Constant, warningOf } from "~/lib/constants";
import type { Settings } from "~/lib/parameters";
import type { Simulation } from "~/lib/settings";

import type { ConstantsState } from "./constants";

/** What the changed constants do to the results */
export function createStatus(options: {
  simulation: Accessor<Simulation>;
  settings: Accessor<Settings>;
  constants: ConstantsState;
}) {
  const { simulation, settings, constants } = options;
  const keys = createMemo(() => Object.keys(constants.changed()) as Constant[]);
  const warned = createMemo(() =>
    keys().filter((key) => warningOf(key, constants.all())),
  );
  const violated = createMemo(() =>
    keys().length
      ? warningsOf(simulation(), settings(), constants.changed())
      : [],
  );
  return {
    /** `undefined`: nothing is changed */
    kind: createMemo(() => {
      if (!keys().length) return undefined;
      return warned().length || violated().length ? "unreliable" : "changed";
    }),
    /** Assumptions that only the changed constants violate, with those that do it */
    violated,
    /** The constant to look at first */
    constant: createMemo((): Constant | undefined =>
      [
        ...warned(),
        ...violated().flatMap(({ constants }) => constants),
        ...keys(),
      ].at(0),
    ),
  };
}
