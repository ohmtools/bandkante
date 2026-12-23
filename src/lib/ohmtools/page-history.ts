// ohmtools/design: shadcn/src/lib/ohmtools/page-history.ts (copied by `ohmtools-design add`, do not edit)

// Why each rule here is there: specs/app-shell.md, "Back", and
// test/page-history.test.mjs.

type Entry = { key: string; index: number; sameDocument: boolean };
type Navigation = EventTarget & {
  readonly currentEntry: Entry | null;
  entries: () => Entry[];
  traverseTo: (key: string) => { committed: Promise<unknown>; finished: Promise<unknown> };
};

// From the bottom up.
const LAYERS = ["page", "sub", "dialog", "popup"] as const;
const SUB = LAYERS.indexOf("sub");
export type Layer = (typeof LAYERS)[number];

type Back = (shownByBrowser: boolean) => boolean;

type Place = { index: number; url: string; state: unknown };

type Level = { layer: Layer; back: Back; asked: boolean; opening: number };

const STORAGE_KEY = "ohmtools.pages";

const levels: Level[] = [];
// `heldKeys[i]` is the entry of `levels[i]`.
let heldKeys: string[] = [];
let ownKeys = new Set<string>();
let navigation: Navigation | undefined;
let queued = false;
let waitingForInput = false;
let leaving: "no" | "maybe" | "reloading" = "no";
let travellingTo: string | null = null;
let openings = 0;
let last: Place | undefined;
// Where the way back to an entry of the app starts.
let detour: Place | undefined;
const undoneAddresses: string[] = [];

export const nextOpening = () => ++openings;

const liesOver = (one: Level, other: Level) => {
  const [layer, otherLayer] = [one, other].map((level) => LAYERS.indexOf(level.layer));
  const alike = layer === otherLayer || (layer <= SUB && otherLayer <= SUB);
  if (alike && one.opening !== other.opening) return one.opening > other.opening;
  return layer > otherLayer;
};

// `opening` is the page's for the page and its sub view alike.
export function openLevel(layer: Layer, back: Back, opening = Infinity): () => void {
  const level: Level = { layer, back, asked: false, opening };
  const above = levels.findIndex((one) => liesOver(one, level));
  levels.splice(above === -1 ? levels.length : above, 0, level);
  later();
  return () => {
    levels.splice(levels.indexOf(level), 1);
    later();
  };
}

export function followHistory(): () => void {
  const found = (window as unknown as { navigation?: Navigation }).navigation;
  // `null` in a sandboxed frame.
  if (!found?.currentEntry) return () => {};
  navigation = found;
  found.addEventListener("currententrychange", onEntryChange);
  found.addEventListener("navigate", onNavigate);
  found.addEventListener("navigateerror", onNavigateError);
  ownKeys = new Set([...ownKeys, ...stored()]);
  // After `location.replace` Chromium keeps the entry's key for the new document.
  if (!entries()[here() - 1]?.sameDocument) ownKeys.delete(found.currentEntry.key);
  remember();
  later();
  return () => {
    found.removeEventListener("currententrychange", onEntryChange);
    found.removeEventListener("navigate", onNavigate);
    found.removeEventListener("navigateerror", onNavigateError);
    navigation = undefined;
  };
}

// On import, before the app adds its own: Chromium calls the window's listeners
// in the order they came, captured or not.
if (typeof window !== "undefined") {
  window.addEventListener("popstate", onPopState, true);
  window.addEventListener("hashchange", onHashChange, true);
  window.addEventListener("pageshow", onPageShow, true);
  window.addEventListener("pointerup", onInput, true);
  window.addEventListener("keydown", onInput, true);
}

function later() {
  if (queued) return;
  queued = true;
  setTimeout(() => {
    queued = false;
    sync();
  });
}

const entries = () => navigation?.entries() ?? [];

const here = () => navigation?.currentEntry?.index ?? -1;

const isOwn = (entry: Entry | undefined): entry is Entry =>
  entry !== undefined && ownKeys.has(entry.key);

const isLeftover = (entry: Entry | undefined) => isOwn(entry) && !heldKeys.includes(entry.key);

const levelsWithEntry = () => (levels[0]?.layer === "popup" ? [] : levels);

function sync(forward = false) {
  if (!navigation || travellingTo !== null || leaving !== "no") return;
  heldKeys = heldKeys.slice(0, levelsWithEntry().length);
  const all = entries();
  let to = here();
  if (forward && isLeftover(all[to]) && !all.slice(to).every(isLeftover)) to++;
  else while (isLeftover(all[to])) to--;
  const entry = all[to];
  if (entry && to !== here()) {
    travel(navigation, entry.key);
    return;
  }
  const missing = levelsWithEntry().length - heldKeys.length;
  if (missing === 0) {
    waitingForInput = false;
    return;
  }
  waitingForInput ||= navigator.userActivation?.isActive === false;
  if (!waitingForInput) push(missing);
}

function push(count: number) {
  try {
    for (let i = 0; i < count; i++) {
      const before = navigation?.currentEntry?.key;
      history.pushState(history.state, "");
      const key = navigation?.currentEntry?.key;
      // Too many at once: Chromium adds none, Safari throws.
      if (key === undefined || key === before) break;
      ownKeys.add(key);
      heldKeys.push(key);
    }
  } catch {}
  ownKeys = new Set(
    entries()
      .filter(isOwn)
      .map((entry) => entry.key),
  );
  store();
  waitingForInput = heldKeys.length < levelsWithEntry().length;
}

function travel(by: Navigation, key: string) {
  travellingTo = key;
  const { committed, finished } = by.traverseTo(key);
  committed.catch(() => {
    if (travellingTo !== key) return;
    travellingTo = null;
    detour = undefined;
    waitingForInput = true;
  });
  finished.catch(() => {});
}

function remember() {
  last = place();
}

const place = (): Place => ({ index: here(), url: location.href, state: history.state });

function onEntryChange(event: Event) {
  const { navigationType } = event as Event & { navigationType: string };
  if (navigationType === "traverse") return;
  const cut = navigationType === "push" ? last : detour;
  if (detour && cut) addOnTopOf(cut);
  remember();
}

// On the way back the app is not yet where it takes itself to be.
function addOnTopOf({ url, state }: Place) {
  const added = place();
  if (detour && last && firesHashChange(last.url, detour.url))
    undoneAddresses.splice(undoneAddresses.lastIndexOf(last.url), 1);
  detour = undefined;
  travellingTo = null;
  history.replaceState(state, "", url);
  history.pushState(added.state, "", added.url);
  later();
}

type NavigateEvent = Event & {
  destination: { sameDocument: boolean };
  downloadRequest: string | null;
  navigationType: string;
};

// A traversal of ours would cancel a navigation that is under way. A link may
// turn out to be a download, which nothing tells: the next input ends that.
function onNavigate(event: Event) {
  const { destination, downloadRequest, navigationType } = event as NavigateEvent;
  if (destination.sameDocument || downloadRequest !== null) return;
  leaving = navigationType === "reload" ? "reloading" : "maybe";
  waitingForInput = true;
}

function onNavigateError() {
  if (leaving !== "reloading") return;
  leaving = "maybe";
  waitingForInput = true;
}

function onPopState(event: PopStateEvent) {
  if (!navigation) return;
  detour = undefined;
  const from = last?.index ?? here();
  const arrived = travellingTo !== null && navigation.currentEntry?.key === travellingTo;
  if (arrived) travellingTo = null;
  const added = arrived ? addedMeanwhile() : undefined;
  if (added || keepAddressAndState()) event.stopImmediatePropagation();
  if (added && added.index !== here()) {
    returnTo(navigation, added);
    return;
  }
  remember();
  const before = heldKeys.length;
  const reached = entries()
    .slice(0, here() + 1)
    .map((entry) => entry.key);
  heldKeys = heldKeys.filter((key) => reached.includes(key));
  if (here() < from && !arrived)
    goBack(before - heldKeys.length, event.hasUAVisualTransition === true);
  sync(here() > from);
}

// `last` is where the app is: it hears nothing of the way there and back.
function addedMeanwhile(): Entry | undefined {
  const entry = last && entries()[last.index];
  return isOwn(entry) ? undefined : entry;
}

function returnTo(by: Navigation, added: Entry) {
  if (last && firesHashChange(last.url, location.href))
    undoneAddresses.push(location.href, last.url);
  detour = place();
  travel(by, added.key);
}

function goBack(count: number, seen: boolean) {
  const above = levelsWithEntry().slice(heldKeys.length).reverse();
  if (above.length > 0) waitingForInput = true;
  for (const level of above.filter((one) => !one.asked).slice(0, Math.max(count, 1))) {
    if (!level.back(seen)) break;
    level.asked = true;
  }
}

function keepAddressAndState(): boolean {
  if (!last) return false;
  const { index, url, state } = last;
  const passed = entries().slice(Math.min(index, here()) + 1, Math.max(index, here()) + 1);
  if (passed.length === 0 || !passed.every(isOwn)) return false;
  const gone = location.href;
  if (url === gone && state === history.state) return true;
  try {
    history.replaceState(state, "", url);
  } catch {
    return false;
  }
  if (firesHashChange(url, gone)) undoneAddresses.push(gone);
  return true;
}

const firesHashChange = (from: string, to: string) =>
  from !== to && from.split("#")[0] === to.split("#")[0];

function onHashChange(event: HashChangeEvent) {
  const at = undoneAddresses.indexOf(event.newURL);
  if (at === -1) return;
  undoneAddresses.splice(at, 1);
  event.stopImmediatePropagation();
}

function onPageShow(event: PageTransitionEvent) {
  if (!event.persisted) return;
  leaving = "no";
  travellingTo = null;
  sync();
}

function onInput() {
  if (!waitingForInput) return;
  waitingForInput = false;
  if (leaving === "maybe") leaving = "no";
  for (const level of levels) level.asked = false;
  sync();
}

function stored(): string[] {
  try {
    const keys: unknown = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(keys) ? keys.filter((key) => typeof key === "string") : [];
  } catch {
    return [];
  }
}

function store() {
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...ownKeys]));
  } catch {}
}
