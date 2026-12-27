// ohmtools/design: solid/src/lib/ohmtools/page-history.ts (copied by `ohmtools-design add`, do not edit)
export type Level = {
  /** Popups lie over all else, a view over its page. */
  layer: "cover" | "view" | "popup";
  /** Does it fill the screen? Unless something open does, back means the app again. */
  isPage: boolean;
  /** The number of its opening, for a view that of its page: the later one lies on top. */
  order: number;
  /** Runs when back has left it. `false`: it stays open. */
  back: (shownByBrowser: boolean) => boolean;
};

/**
 * Opens a level of the browser's back and returns what closes it. Call it as soon as something is asked
 * open: browsers skip an entry that comes long after the press.
 */
export type OpenLevel = (level: Level) => () => void;

type Entry = Pick<NavigationHistoryEntry, "key" | "index" | "getState">;
type Address = { url: string; state: unknown };
type Held = Pick<Level, "layer" | "order"> & { key: string };

const isOf = (one: Held, { layer, order }: Level) =>
  one.layer === layer && one.order === order;

type Doing =
  | { kind: "resting" }
  | { kind: "waitingForPress" }
  | {
      kind: "travelling";
      to: string;
      isHeardByApp: boolean;
      addedByApp: Address[];
    }
  /** A traversal would call it off. */
  | { kind: "leavingDocument"; untilPress: boolean };

const RESTING: Doing = { kind: "resting" };
const WAITING: Doing = { kind: "waitingForPress" };

/** The state of an entry in the Navigation API: browsers keep it through reloads and in other documents. */
const MARK = "ohmtools-level";
const isOurs = (entry: Entry) => entry.getState() === MARK;

function levelsWithEntry(open: readonly Level[]): readonly Level[] {
  if (!open.some(({ isPage }) => isPage)) return [];
  const isIn = (layer: Level["layer"], one: Level) =>
    Number(one.layer === layer);
  return open.toSorted(
    (one, other) =>
      isIn("popup", one) - isIn("popup", other) ||
      one.order - other.order ||
      isIn("view", one) - isIn("view", other),
  );
}

/** The one at `index` or, over it, levels: then the nearest below */
const appEntryAt = (entries: readonly Entry[], index: number) =>
  entries.findLastIndex((one, i) => i <= index && !isOurs(one));

/** From the entry of a closed level: up, one by one, if the way came from below, else down to what is open */
function wayOn(
  entries: readonly Entry[],
  held: readonly Held[],
  from: number,
  here: number,
) {
  const isClosed = (one: Entry) =>
    isOurs(one) && !held.some(({ key }) => key === one.key);
  if (!entries.slice(here, here + 1).some(isClosed)) return undefined;
  const above = from < here ? entries[here + 1] : undefined;
  return above ?? entries.slice(0, here).findLast((one) => !isClosed(one));
}

/**
 * Keeps an entry in the window's history for each open level. A press of back comes in at `arrive`, which
 * asks the levels whose entries were left to go; `settle` then makes entries and levels match again.
 */
export function followBack(browser: Window | undefined): OpenLevel {
  if (!browser?.navigation) return () => () => {};
  const { history, location, navigation, navigator } = browser;
  const here = () => navigation.currentEntry!.index;
  const address = (): Address => ({ url: location.href, state: history.state });

  let doing: Doing = RESTING;
  let open: readonly Level[] = [];
  /** The open levels' entries, bottom to top, with whose they are */
  let held: readonly Held[] = [];
  let appAddress = address();
  /** Between `currententrychange` and `popstate` */
  let left: { index: number; url: string } | undefined;
  let silencedHashchanges: readonly string[] = [];

  let timer: ReturnType<typeof setTimeout> | undefined;
  // WebKit tells of a reload only in a timer, and a traversal before that would call it off.
  function settleSoon() {
    clearTimeout(timer);
    timer = setTimeout(() => (timer = setTimeout(settle)));
  }

  function settle() {
    if (doing.kind === "travelling" || doing.kind === "leavingDocument") return;
    // WebKit loses it in a tab that has been to another site.
    if (!navigation.currentEntry) return;
    held = handOut(heldBelow());
    if (!travelOn(here())) addEntries();
  }

  function addEntries() {
    if (doing.kind !== "resting" || !navigation.currentEntry) return;
    held = handOut(held);
    levelsWithEntry(open)
      .filter((level) => !held.some((one) => isOf(one, level)))
      .every(addEntry);
  }

  /** Below the app's newest entry each level keeps its own; those above it go to the others, from the lowest. */
  function handOut(all: readonly Held[]) {
    const entries = navigation.entries();
    const newest = appEntryAt(entries, here());
    const levels = levelsWithEntry(open);
    const isFree = ({ key }: Held) =>
      entries.findIndex((one) => one.key === key) > newest;
    const kept = all.filter(
      (one) => !isFree(one) && levels.some((level) => isOf(one, level)),
    );
    const others = levels.filter(
      (level) => !kept.some((one) => isOf(one, level)),
    );
    const free = all.filter(isFree).slice(0, others.length);
    return [
      ...kept,
      ...free.map(({ key }, i) => {
        const { layer, order } = others[i]!;
        return { key, layer, order };
      }),
    ];
  }

  function heldBelow() {
    const above = navigation.entries().slice(here() + 1);
    return held.filter(({ key }) => !above.some((one) => one.key === key));
  }

  function addEntry({ layer, order }: Level) {
    // Chromium's back button skips what was added without a press.
    if (!navigator.userActivation.isActive) return false;
    const before = navigation.currentEntry!.key;
    try {
      history.pushState(history.state, "");
    } catch {
      // Safari throws after 100 changes in 30 seconds, Chromium ignores those after 200 in 10.
    }
    const { key } = navigation.currentEntry!;
    if (key === before) return false;
    navigation.updateCurrentEntry({ state: MARK });
    held = [...held, { key, layer, order }];
    return true;
  }

  function travelOn(from: number) {
    const entries = navigation.entries();
    const to = wayOn(entries, held, from, here());
    if (!to) return false;
    const isHeardByApp =
      appEntryAt(entries, to.index) !== appEntryAt(entries, here());
    const travel: Doing = {
      kind: "travelling",
      to: to.key,
      isHeardByApp,
      addedByApp: [],
    };
    doing = travel;
    // Not to be called off in `navigate`: in WebKit the next back would then leave the app.
    navigation.traverseTo(to.key).committed?.catch(() => {
      if (doing !== travel) return;
      doing = RESTING;
      settleSoon();
    });
    return true;
  }

  function arrive(event: PopStateEvent) {
    if (!left) return;
    const from = left;
    left = undefined;
    const { key, url } = navigation.currentEntry!;
    const entries = navigation.entries();
    const isBack = here() < from.index;
    const travel =
      doing.kind === "travelling" && doing.to === key ? doing : undefined;
    const isMoveOfApp =
      appEntryAt(entries, from.index) !== appEntryAt(entries, here());
    doing = RESTING;
    if (travel?.isHeardByApp ?? isMoveOfApp) appAddress = address();
    else {
      event.stopImmediatePropagation();
      if (from.url !== url)
        silencedHashchanges = [...silencedHashchanges, `${from.url} ${url}`];
      show([appAddress, ...(travel?.addedByApp ?? [])]);
    }
    if (isBack && !travel && askToGo(event.hasUAVisualTransition))
      doing = WAITING;
    travelOn(from.index);
    settleSoon();
  }

  /** The first on the entry the browser is at, the others on entries of their own */
  function show([first, ...others]: [Address, ...Address[]]) {
    try {
      if (first.url !== location.href || first.state !== history.state)
        history.replaceState(first.state, "", first.url);
      for (const { state, url } of others) history.pushState(state, "", url);
    } catch {
      // Safari's limit, as in `addEntry`
    }
  }

  /** As many levels as entries were left, or the top one if any still waits for its entry */
  function askToGo(shownByBrowser: boolean) {
    const levels = levelsWithEntry(open);
    const isOneWaiting = levels.length > held.length;
    const kept = heldBelow();
    const count = held.length - kept.length || Number(isOneWaiting);
    held = kept;
    for (const level of levels.toReversed().slice(0, count))
      if (!level.back(shownByBrowser)) break;
    return count > 0;
  }

  navigation.addEventListener(
    "currententrychange",
    ({ navigationType, from }) => {
      if (navigationType === "traverse")
        left = { index: from.index, url: from.url! };
      if (navigationType !== "push" && navigationType !== "replace") return;
      const added = doing.kind === "travelling" ? doing.addedByApp : undefined;
      if (added && navigationType === "push") added.push(address());
      else if (added?.length) added.splice(-1, 1, address());
      else appAddress = address();
      // `replaceState` drops the mark, a link to another place in the document takes it along.
      const keepsMark = navigationType === "replace" && isOurs(from);
      if (isOurs(navigation.currentEntry!) !== keepsMark)
        navigation.updateCurrentEntry({ state: keepsMark ? MARK : null });
    },
  );
  // As this file loads, before the app's: Chromium calls a window's listeners in the order they came.
  browser.addEventListener("popstate", arrive);
  browser.addEventListener("hashchange", (event) => {
    const at = silencedHashchanges.indexOf(`${event.oldURL} ${event.newURL}`);
    if (at === -1) return;
    event.stopImmediatePropagation();
    silencedHashchanges = silencedHashchanges.toSpliced(at, 1);
  });

  const press = () => {
    if (
      doing.kind === "waitingForPress" ||
      (doing.kind === "leavingDocument" && doing.untilPress)
    )
      doing = RESTING;
    settleSoon();
  };
  browser.addEventListener("pointerup", press, true);
  browser.addEventListener("keydown", press, true);

  navigation.addEventListener("navigate", ({ destination, navigationType }) => {
    if (destination.sameDocument) return;
    // A link may turn out to be a download, and nothing tells.
    doing = {
      kind: "leavingDocument",
      untilPress: navigationType !== "reload",
    };
  });
  navigation.addEventListener("navigateerror", () => {
    // Not yet over: Chromium fires it, too, as the app writes its address during a reload that goes on.
    if (doing.kind === "leavingDocument")
      doing = { ...doing, untilPress: true };
  });
  browser.addEventListener("pageshow", ({ persisted }) => {
    if (!persisted) return;
    doing = RESTING;
    appAddress = address();
    settleSoon();
  });

  // After a reload the entry may be that of a page which is open no more.
  settleSoon();

  return (level) => {
    open = [...open, level];
    // Not with `settle`: the page is already seen by then, and back would leave the app.
    queueMicrotask(addEntries);
    settleSoon();
    return () => {
      open = open.filter((one) => one !== level);
      settleSoon();
    };
  };
}

export const openLevel = followBack(
  typeof window === "undefined" ? undefined : window,
);
