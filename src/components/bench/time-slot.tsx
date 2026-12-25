import { createSignal } from "solid-js";

const [slot, setSlot] = createSignal<HTMLElement | undefined>(undefined, {
  ownedWrite: true,
});

/** Where the time controls stand while the window is wide, if the header has a place for them */
export const timeSlot = slot;

/** For the header: the place of the time controls and a line after them, only while they are there */
export const TimeSlot = () => (
  <>
    <div ref={setSlot} class="peer empty:hidden" />
    <div class="mx-1 h-6 w-px bg-border peer-empty:hidden" />
  </>
);
