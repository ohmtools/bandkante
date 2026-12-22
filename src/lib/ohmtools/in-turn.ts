// ohmtools/design: shadcn/src/lib/ohmtools/in-turn.ts (copied by `ohmtools-design add`, do not edit)
type Waiting = { order: number; show: () => void };

let waiting: Waiting[] = [];

// Base UI hides from screen readers what is there as a modal opens. Popups a turned phone
// shows anew all at once would hide each other, so they come one by one, the lowest first.
// In the same frame, but not in a microtask: one runs after each component's media query.
export function showInTurn(order: number, show: () => void): () => void {
  const one = { order, show };
  if (waiting.length === 0) requestAnimationFrame(showAll);
  waiting.push(one);
  return () => {
    waiting = waiting.filter((other) => other !== one);
  };
}

function showAll() {
  const all = waiting.sort((a, b) => a.order - b.order);
  waiting = [];
  for (const { show } of all) show();
}
