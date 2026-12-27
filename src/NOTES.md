# How Bandkante is built

What holds for more than one file; a remark on one place is the comment there.

## From a control to the picture

```text
settings ──► change ──► State of the moment ──► device, lens, charts, numbers
               ▲  time          │
               └────────────────┘ a new change begins at what is shown
```

A `State` (`lib/device.ts`) is one device at one moment, complete in itself.
Pictures, numbers, particles and texts take everything from it and never ask
whether something runs. Map, limits, shadows and charts use the same functions.

| Step                                        | Where                                                        |
| ------------------------------------------- | ------------------------------------------------------------ |
| How far a control goes                      | `lib/limits.ts`                                              |
| The steady state of some settings           | `solve` in `lib/{crystal,junction,bipolar,mosfet}/`          |
| What a change begins, and each moment of it | `lib/time/`; stored charge follows `lib/diffusion.ts`        |
| Where the carriers are, from the time alone | `lib/particles/`                                             |
| Which effect this is, and where it is named | `cases`, `effects`, `hints` of a simulation, `lib/effect.ts` |
| A value with its formula and the numbers    | `lib/formulas.ts`                                            |
| Centimetres to places in the picture        | `lib/places.ts`, the only file that knows both               |

`state/` holds the signals, `lib/` computes without Solid, components show.
`App.tsx` makes the state once; everything else asks `useApp()`.

- **What changes with every frame** (`moment`, `particles`, `clock.t`) is read
  only where it is drawn. Text reads `numbers`, the same ten times a second.
- **Smooth before exact.** An animation explains; where a frame takes too long,
  it computes more coarsely. Its beginning and its end are exact.
- **The same picture at the same time.** A process and its particles are pure
  functions of the time, so a step forward and one back lead to the same place.
- **pnp and pFET are computed as npn and nFET** of silicon whose electrons and
  holes are `swapped`; `asPnp` and `asPfet` turn the finished picture. Settings,
  values and links hold those of the npn; `mirrored` in the data says what is
  shown with the other sign. Profiles and charts already have the signs that are
  shown.
- **Data stays data**: constants, parameters, quantities and formulas in
  `lib/data/`, effects, guide and presets in `lib/texts/`, keyed by names that
  are types.

## Adding something

- An effect: found in its simulation, text in `lib/texts/effects.json`, a step
  in `guide.json`, a look in `components/map/looks.ts`.
- A constant or a parameter: its entry in `lib/data/`. Settings, link and
  legend follow.
- A value: its key in `quantities.json`, its number in `valuesOf` of the
  simulation, its formula in `formulas.json`.

Tests say where one of these is missing.

## Reference values

`test/reference/` holds several thousand cases, made before this code and apart
from it. `corrected` marks one that was wrong at first, with the reason. They
are not changed to suit the code.
