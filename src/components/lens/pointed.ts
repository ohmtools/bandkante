import { createRoot, createSignal } from "solid-js";

/** Where the mouse is over the device, 0 to 1: the lens reads off there and not at the read head. */
export const [pointed, setPointed] = createRoot(() =>
  createSignal<number | null>(null),
);
