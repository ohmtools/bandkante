// ohmtools/design: solid/src/lib/ohmtools/gathered.ts (copied by `ohmtools-design add`, do not edit)
import { type Accessor, createSignal, onCleanup } from "solid-js";

/** What several components tell of themselves, each for as long as it is there; `undefined` tells nothing. */
export function createGathered<One>() {
  const [all, setAll] = createSignal<readonly Accessor<One | undefined>[]>([], {
    ownedWrite: true,
  });
  const gathered = () => all().flatMap((one) => one() ?? []);
  const add = (one: Accessor<One | undefined>) => {
    setAll((others) => [...others, one]);
    onCleanup(() =>
      setAll((others) => others.filter((other) => other !== one)),
    );
  };
  return [gathered, add] as const;
}
