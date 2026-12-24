# src — notes

How the parts work together. What the app looks like is in `DESIGN.md`.

## From the parameters to the picture

- `lib/sims/` holds the four models: pure functions, parameters and constants in, state out, with the
  detection of cases and hints. Limits, map and stored solutions reach them through `lib/models.ts`, the
  bench through `src/sims/`, which adds what one sees (values, marks, charts, drawing).
- `lib/view.ts` turns a state into a `Frame`: profiles over the position on screen (`lib/frame.ts`). Every
  change is one `Process` (`lib/process.ts`; which one: `lib/next-process.ts`) from the frame shown to the
  new one; storage charge and light follow a stored solution of the time-dependent diffusion
  (`lib/transient.ts`). `lib/plans.ts` says which particles belong to a state, `lib/particles.ts` where they
  are, as a pure function of the clock; `lib/draw/` draws both.
- Heavy computing runs in web workers (`lib/worker.ts`), reached only through `lib/compute.ts`: the stored
  solutions (`lib/stored.ts`) and the map (`lib/mapgrid.ts`).
- `SimRoot` (`components/bench/`) computes and builds the pieces of the bench, `arrangements.tsx` places the
  same pieces on every step (why: `usePieces`). What a turn would still lose is kept by `setup.ts` (the open
  popup), `FocusRelay` and `bench-focus.ts` (the focus).
- The React Compiler keeps what a component computed until its props or state change. So nothing that changes
  by itself (clock, process, refs, the DOM) is read while rendering, but in `SimRoot`, which says `'use no memo'`
  and hands its children only finished values; and no effect counts on a render that changes nothing.

## Adding something

- An effect: detection in the model, entry in `lib/effects.ts`, text in `texts/effects.ts` (de and en).
- A constant: entry in `lib/constants.ts`, name in `texts/names.ts`; a test demands that a computation uses it.

## Symbols

They follow the lecture notes in texts, formulas and code, in English, too: W for energies, U for voltages,
E for the field strength.
