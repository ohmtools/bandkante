# Known issues

Rare, harmless cases that are left on purpose: mending them would cost more code
than they are worth. Do not report or mend them again, unless one turns out to
be more frequent or worse than it says here. The commit tells the reasons and
how it was mended before. An entry goes when its case is gone; open tasks do not
belong here.

What comes from the shared components stands in the
[design's list](https://github.com/ohmtools/design/blob/main/KNOWN_ISSUES.md).

## Bench

- A small tablet turned while a value is typed in a popup of the setup closes
  the field. What was typed counts. (`4bae743`)
- If the window becomes so narrow or low that the control with the focus goes,
  such as w_B or L_n, the focus is on the page. (`752893d`)
- On a phone a press up to 32 px beside the lamp moves the lamp, not the place
  read off. (`8621c2b`)

## Guide

- A control moved within the 0.7 s in which the thought experiment takes the
  metal away: the experiment shows only once the metal is gone. (`35ebe1d`)
- Esc in a field that was opened while a step of the guide still glides leaves
  the control at a place on its way. (`09262b3`)

## Junction

- A change between t_s and t_rr ends "stored charge", however small it is: time
  runs fast again, and the depletion zone opens more slowly than without it. A
  reference case (`less reverse voltage while the current decays`) holds it.
  (`386c90d`)

## MOSFET

- On a phone a long name of the effect, such as "Sperrbereich, Unterschwelle",
  covers the tip of the ψ_s arrow. (`2032abb`)
- In a hot substrate (from about 350 K) with a forward U_BS the lens may name
  another state of the surface than the channel has: flat band while it
  conducts, or threshold while it is closed. The threshold takes φ_b of 300 K,
  the surface that of T, and a reference case holds both. (`f94db60`)
- With little doping and a high U_DS only one or two holes are left in the
  substrate, also below the source, where there is room for more. (`2b18413`)

## Time

- "Adjust automatically" switched off and on again while stored charge flows off:
  the rest of that process can take a minute. (`59490e3`)

## Storage, several tabs

- After a link, or with two tabs, a simulation can open with another lens, chart
  or slow motion than the one chosen last. (`4b8f96f`)
- Where the browser stores nothing, a page that comes back from the history has
  lost its shadows and changed constants. (`14dce64`)

## Shadows

- A double press on "delete shadow" deletes the next one, too. Both can be
  brought back. (`b34dacc`)
