# src — notes

What the app looks like (bench, device, lenses, charts) is in `DESIGN.md`; "App shell" and "Which group"
below refer to the `DESIGN.md` of ohmtools/design.

## Shell

- `src/index.css` is the template `shadcn/index.css` of the design: it imports
  `src/styles/ohmtools.css` and adds only what is our own (`font-math`, no unwanted transitions with
  `prefers-reduced-motion`). `slider` in `src/components/ui/` comes from faltung, not from the design.
  oxlint leaves the copies out.
- `AppShell` outside: header with logo and name. On the right, wide and sideways, first the time
  controls, which `SimRoot` puts by portal into the slot from `App` (sideways only as long as the row
  holds them with their steps: `useHeaderTimeLevel`, else at the top of the bench beside "Setup"; how
  tight it is, is measured, not taken from fixed widths; upright they stand at the top right of the
  bench, on the phone beside the "Setup" button). Then "Constants changed" or "Results unreliable", the
  presets (`src/lib/presets.ts`, menu), the buttons of the sidebars measurement, map, guide, settings
  last. The header stays one row, see `DESIGN.md`.
- The four simulations (`src/lib/sims.ts`) are `Views`: tabs in the header from `compact:` on, on the
  phone in the bar at the bottom (short names).
- Measurement, map and guide are `Panel` with `usePanels()`: wide, sidebars whose width one drags
  (`PANEL_WIDTHS` in `src/lib/layout.ts` gives only start, minimum and maximum, the dragged width stays
  on the device); from 1600 px on two side by side, else one. "Constants changed" opens the settings
  with `showSection('constants')`. Under `wide:` the guide stands as a card above the device, so that the
  bench stays usable. Settings are an `Area` (General, Constants, About).
- Whatever opens at a thing (material, lifetime, photon energy, channel doping, formula of a value,
  speed, picking chart and axes) is a `Popup`.
- A name stands whole or not at all: `Fit` (`src/components/fit.tsx`) instead of `truncate`; in the
  canvas draw only what fits.
- Every step is one view tall, the page never scrolls (not in Safari either: `src/lib/no-scroll.ts`).
  `wide:` depends on the width alone: under 600 px height (`short:`) the bench of the phone sideways
  stands beside the sidebars. What gives way first with a large browser font is measured:
  `pickTimeRow`, see `DESIGN.md`. Every region that scrolls is `relative` ("App shell"). Side padding is
  `GUTTER` from `src/lib/layout.ts`.

## Structure

- `src/lib/` holds no React and no texts. `constants.ts` is the register of all constants (default,
  unit, fixed limits, range of trust, source); no physical constant stands as a number in an equation.
  `physics/` holds the shared equations and solvers, `sims/` the four models (pure functions: parameters
  and constants in, state out) with the detection of the cases and hints. `effects.ts` names for every
  effect K1.1 to K5.15 the parameters that cause it: tests and guide use the same ones.
- `limits.ts`: limits of the controls. Forbidden is what would destroy the device (current density,
  field in the oxide) or what the lecture notes do not cover (punch-through, Zener breakdown at the
  collector, substrate diode in forward bias …); `restrict` stops a control before it, the map hatches
  such cells, characteristics end there. Initial states, presets and every effect lie within (tests).
  `App` remembers the wish (`paramsBy`) and shows what of it holds (`params`, derived with `sanitize`):
  so changed constants, links, presets and shadows hold without a check of their own.
- `shadows.ts`: shadows are remembered settings (parameters and changed constants) with a colour; never
  two with the same settings (test in `shadows.test.ts`). Settings are compared by `sameValue`
  (`params.ts`), never `===`: arrow steps leave a rounding rest. The bench computes the picture again.
- Only checked values reach the state from link and storage (`validParams`, `validChanges`,
  `readShadows`). Shadows and constants follow the other tabs (`onOtherTab`): store on the change, never
  in an effect.
- Every axis of every chart carries quantity, symbol and unit (`m.axis`, lenses through
  `src/sims/axes.ts`); a new chart, too.
- `frame.ts`, `view.ts`, `process.ts`, `transient.ts`, `particles.ts`, `plans.ts` and `draw/` make the
  picture: profiles over the position on screen, one process per change (stored solutions of the
  time-dependent diffusion), particles as a pure function of the clock. No particle comes out of nowhere
  (test in `process.test.ts`), every pair has exactly one ring (`particles.test.ts`). What the lens draws
  from the state and glides with T, τ or U stands in `scalars` of the picture (`view.ts`), never from the
  end state (test "at the start everything is as before").
- Heavy computing runs in the web worker (`worker.ts`, reached through `compute.ts`): the stored
  solutions (`stored.ts`) and the map (`mapgrid.ts`), both through `models.ts` without an interface. Until
  a solution is there the picture waits; bands and depletion zone then follow the junction voltage from
  the solution (`zoneProgress` in `process.ts`).
- `src/sims/` connects model and bench per simulation (values, marks, charts, drawing);
  `src/components/bench/` is the bench: `SimRoot` computes and builds its pieces, each exactly once
  (`usePieces`), `arrangements.tsx` arranges the same pieces per step. Never build a piece anew per step:
  on a turn its element moves, and what is open, typed and focused stays (`setup.ts`, `FocusRelay` and
  `bench-focus.ts` see to the rest). `measurement.tsx`, `map.tsx`, `guide.tsx` and
  `constants-settings.tsx` are the sidebars and the section of the settings.
- A new effect: detection in the model, entry in `effects.ts`, text in `src/texts/effects.ts` (de and
  en); a hint that holds almost everywhere goes into `GENERIC` in `effects.ts` (the card shows two, the
  specific ones first: `shownHints`). A new constant: entry in the register, name in
  `src/texts/names.ts`; the test "every constant changes at least one result" demands that a computation
  uses it.

## Languages of the interface

- German and English after the browser; the only switch are the tabs in the settings. A change of
  language reloads (`src/i18n.ts`); without storage the language stays, a message says so.
- Symbols follow the lecture notes, in English, too: W for energies, U for voltages, E for the field
  strength. Numbers and units are European in both languages (decimal comma, narrow space between the
  thousands, SI): `src/lib/format.ts` knows no language. Page references "S. 115" stand in `effects.ts`
  and `formulas.ts`, the interface translates "S." and "Zusatz …".

## Repository

The GitHub repository uses SHA-256 for git objects: `git init --object-format=sha256` locally; in the
workflows `git` clones itself, because `actions/checkout` cannot fetch the format. A version with a hyphen
(`1.3.0-rc.1`, set in `package.json`) becomes a pre-release without a `latest` image.
