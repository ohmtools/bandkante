// ohmtools/design: shadcn/src/lib/ohmtools/in-turn.ts (copied by `ohmtools-design add`, do not edit)
type Waiting = { order: number; show: (overAnother: boolean) => boolean };

type Open = { order: number; comeAnew: () => void };

let waiting: Waiting[] = [];
let open: Open[] = [];

export function whileOpen(order: number, comeAnew: () => void): () => void {
  const one = { order, comeAnew };
  open.push(one);
  return () => {
    open = open.filter((other) => other !== one);
  };
}

// For a popup that appears under others without a turn: it hides them as if it lay on top.
export function comeAnewAbove(order: number) {
  for (const one of open) if (one.order > order) one.comeAnew();
}

let popups: number[] = [];

export function popupOpen(order: number): () => void {
  popups.push(order);
  return () => {
    popups = popups.filter((other) => other !== order);
  };
}

export const overPopup = (order: number) => popups.some((other) => other < order);

// Base UI hides from screen readers what is there as a modal opens. Popups a turned phone
// shows anew all at once would hide each other, so they come one by one, the lowest first.
export function showInTurn(order: number, show: Waiting["show"]): () => void {
  const one = { order, show };
  if (waiting.length === 0) requestAnimationFrame(showAll);
  waiting.push(one);
  return () => {
    waiting = waiting.filter((other) => other !== one);
  };
}

function showAll() {
  let overAnother = false;
  while (waiting.length > 0) {
    const next = waiting.reduce((lowest, one) => (one.order < lowest.order ? one : lowest));
    waiting = waiting.filter((one) => one !== next);
    if (next.show(overAnother)) overAnother = true;
  }
}
