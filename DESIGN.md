# Bandkante's look

What every OhmTools project shares is in the
[design's `DESIGN.md`](https://github.com/ohmtools/design/blob/main/DESIGN.md);
here stands only what this app decides for itself.

## Principles

- **Only what one could change on a real device is on the bench**, each control
  at the thing it changes. Constants of nature and of the model are in the
  settings.
- **No modes.** An effect is a region of the settings and shows by itself.
- **A calculated value never looks like an input**: it has a dotted line and
  opens its formula.
- **Device and lens share the x axis.** To compare them is the core of the app.
- **The same places at every size**: time at the top, the device's setup above
  or left of it, voltages at the bottom, on the wires. Turning the screen moves
  things; what is open stays open, and the focus stays where it was.
- **Nothing scrolls but sidebars, lists, long texts and, in a low window, the
  bench.** Device and lens share the height that is left, but keep a least one;
  every row stays, and the voltages stay in sight.
- **A name is whole or not there**, never "Emi…".

## Colours

| Meaning                                 | Colour       | Form                 |
| --------------------------------------- | ------------ | -------------------- |
| Electron, negative ion, n region        | `kind-ue`    | filled dot, ⊖        |
| Hole, positive ion, p region            | `kind-pr`    | ring, ⊕              |
| Fermi level, quasi-Fermi levels         | `kind-s`     | dashed               |
| Field                                   | `kind-tu`    | line with light fill |
| Band edges, characteristics             | `foreground` | line                 |
| Metal, wires, contacts, gate            | `ring`       | fill or line         |
| Operating point, effect, cut, read head | `accent-red` | dot, line with a dot |
| Light                                   | `warning`    | cone from the lamp   |

A pair flashes amber where it is created and violet where it recombines.

## Pictures

- **No carrier comes out of nowhere.** It enters at a contact, as one of a pair
  or from an impurity, and leaves the same ways. Every pair has one flash.
- What is not to scale says so beside the lens. The number of majorities follows
  the logarithm of their density, that of the minorities the root of theirs, so
  that one sees stored charge flow off.
- Many small dots rather than a few large ones: how dense they stand has to tell
  the density. Minorities stand where the profile has them, in a short base on a
  triangle.
- In every device carriers move as a crowd where the current takes them. The
  thermal motion of each one is less than the radius of its dot: more would hide
  where the current goes. They are fast only in a depletion zone, and no majority
  flies through its region. For each one that is lost at a junction the crowd
  moves up a little, and at the contact the next one comes in, so their density
  stays. The current is not drawn on top: it is those who cross the zones, the
  base and the channel.
- An equilibrium is no standstill: without a voltage now and then one crosses a
  junction, as many in one direction as in the other.
- The voltage across each depletion zone is an arrow on the device with the name
  of the lecture notes: from the n to the p side, under the gate from the
  surface into the substrate. It is as long as the zone is wide, and so grows
  with the voltage.
- Two areas of the map that meet always look different, also to those who do not
  tell red from green.
- A shadow is a thin line in its own colour and dashes and always the steady
  state. What is there now is solid; of several curves in a chart the first.

## Time

- Every change glides from what is shown to the new state. On the screen that
  takes a few seconds at most, whatever it takes in the device.
- Light and the switch into reverse act at once, their effects take time.
- While stored charge flows off, time runs slower by itself: storage and reverse
  recovery time are to be seen.
- Pause stops everything that moves by itself. With `prefers-reduced-motion`
  nothing moves; steps still lead through the last change.

## Numbers

Three digits, always with a unit, powers of ten instead of 0,000…. The decimal
comma stands in English, too, as in the lecture notes; both comma and point can
be typed.
