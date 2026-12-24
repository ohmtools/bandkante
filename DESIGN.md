# bandkante's look

How Bandkante looks and works: the workbench, the device, the lens and the
sidebars. These rules bind this app only. What every OhmTools project shares
(the colour scheme, the app shell's element groups, spacing, the type sizes,
no uppercase text, no sharp corners, the logo) is in
[ohmtools/design](https://github.com/ohmtools/design): its `DESIGN.md` and
`specs/app-shell.md`. "App shell", "Which group" and "Motion" below refer to
those files.

## Principle

- **The same places on every step.** Time controls at the top right: in the
  header where its one row holds them (wide, and phones sideways), else in
  the first row of the bench right under it (iPad and phone upright). The
  setup of the device (environment, tiles, dopings) at the top left, above
  the device: shown on the wide and the iPad step, behind the named "Setup"
  button on phones. The voltages (sources) at the bottom. Settings (the
  header's sliders icon) and setup (a wrench with its name) never share an
  icon.

- **Only parameters on the bench.** What one could change on a real device
  (material, doping, widths, recombination centres, voltages, temperature,
  light) sits on the thing it changes. Background values (natural constants,
  material values, model values, detection thresholds) live only in the
  settings ("Constants"). Computed values never look like an input: they are
  dotted underlined and open their formula.
- **No modes, no scenarios.** Every effect is a region of the parameter space
  and shows by itself. The only switches are npn/pnp and nFET/pFET.
- **Device and lens share the x axis**, on every step, because comparing them
  is the core of the app. Dashed lines carry the depletion edges through the
  lens.

## The workbench (wide)

- Header 56px: logo and name, the four simulations as tabs, then the time
  controls (step back, pause, step forward, the speed button with a gauge,
  the ratio with a decimal prefix "1 : 50k" and a chevron; no word "slow motion"), a 1px
  divider, (when constants differ from the defaults) "Constants changed" or,
  with a warning triangle in `warning`, "Results unreliable"; the presets
  (icon only, a flask); the sidebar
  buttons (measurement, map, guide) pressed while open, the guide with its
  name; settings last. The header must stay one row: below 1440px the status
  and the guide show only their icon (name in the tooltip) and the speed
  button leaves out the real time of a process; below 1112px the tabs
  take the short names of the phone (as on phones sideways), also upright, so
  that they stay the same when an iPad is turned. It is one row in every frame,
  also while a window is dragged narrower; on a small phone sideways, or with a
  large font there, the tabs that do not fit scroll in it, the picked one in
  sight.
- **The step buttons stay.** Where the time controls stand (header or bench)
  they give way by measurement, not at fixed widths (`timeWidths`,
  `pickTimeLevel` in `src/lib/layout.ts`): first the gauge and the chevron
  of the speed button (only the ratio), only then the step buttons, which
  then sit in the speed popover beside the step size. On phones sideways
  the time controls leave the header for the top of the bench rather than
  lose their steps there.
- Presets: a menu of a few classic devices and operating points per
  simulation (`src/lib/presets.ts`), each with its name and one muted line;
  the first is the initial state, the one set now is ticked (the read head of
  the MOSFET and the place of a lamp that is off do not count). A preset sets
  all parameters of the simulation (constants, lens and chart stay).
- On phones, and in windows up to about 720px, the name beside the logo gives
  way to the buttons and tabs: when it does not fit whole, only the logo stays
  (never "Bandk…").
- Below, with `GUTTER`: the environment column (84px: thermometer, two tiles,
  link and reset at the bottom), the stage (the rest, at most 1500px
  wide on very wide windows so charts stay readable) and the sidebar.
- The stage from top to bottom: a head row (72px, three controls: the
  dopings in the order of the regions, each named after its region with a
  swatch (n blue, p orange, flipping with npn/pnp and nFET/pFET; the pn
  junction's "p region" is the menu for metal), the lamp (narrower) or the
  gate source in the middle), the device (flex 200, at least 96px), the dimension row (36px),
  the lens tabs (with a mono hint on the right and the shadow toggle; when
  the tabs do not fit whole, the lens menu of the phone instead, never a tab
  row that scrolls), the
  lens (flex 250, at least 112px), the badges on the wires and the sources
  (72px).
- Wires are 1.5px `ring` along the 16px margin of the stage; dots in
  `foreground` run on them in conventional current direction, at a speed that
  follows the logarithm of the current; reversed for reverse current,
  invisible without current. Transistor and MOSFET: emitter (source) down to
  the node between the two sources, base (substrate) out of the bottom of the
  device and parallel down to the left source, collector (drain) to the right
  source; the node rule holds in the dots (the wire between the sources carries
  the base (substrate) current left of the node and the collector (drain)
  current right of it); the gate source sits in the head row with a short wire
  to the gate. A source's + stands at its positive end: for U_CE and U_DS on
  the right, at the collector (drain).
- Controls: name on the left, symbol (KaTeX) and value field on the right,
  the track below. In a source (and the gate) name, symbol and value are
  centred, the scale below names both ends with their unit and the 0; for a
  mirrored slider (pnp, pFET) the ends swap their signs. The value field is 24px high in mono with a larger hit
  area; typing accepts `4,5e14`, `4,5·10^14` and decimal prefixes, never a
  unit (`300m` in a volt field; in a µm field `500n` is 500 nm, the typed
  prefix replaces the field's; in the constants, where the unit stands beside
  the field, it then shows only the base unit: `20m` beside `eV` in a meV
  field), valid values apply at once,
  Enter closes, Esc restores, the range and errors show below (moved sideways
  or above the field where something would cut them off). What is out of range
  or unreadable does not apply, nor does its valid beginning (the 3 of `30`):
  the value from before typing holds again at once, so nothing half-typed
  stays however the field is left; the same in the constants. An entry lasts
  until the field is left: a turn of the device in the middle of it changes
  neither the text nor the value that comes back. The track is
  filled from the left to the thumb, for voltages from 0 in the middle. Marks
  (2 × 7px, `foreground`) above the track show where an effect begins;
  tapping one names it (the tooltip with a mouse, a toast with a finger, in the
  other half of the screen so that it covers neither slider nor value) and
  moves the slider there. An arrow key goes to the next step, also from a
  value between two steps; the last value not set by a key (preset, typed,
  dragged) counts as a step itself, so that keys there and back return to it;
  Page Up and Page Down go ten steps, Home and End to the ends; with Alt,
  Ctrl or ⌘ a key is not the slider's. The handles in the device take the
  same keys (`useSliderKeys`).
  A second finger on a track is ignored while the first drags.
- In forced colours (Windows high contrast) the browser drops backgrounds:
  tracks get a border, and what is only a fill (filled part, the line of a
  handle, mark, thermometer bulb, knob of a switch) takes `CanvasText`. Where
  the colour is the information (shadows, region swatches, legend lines of the
  charts, the red dot of the current effect, the point in the map, the lamp)
  it stays (`forced-color-adjust-none`). The ring around a focused thumb is a
  shadow and goes too: an outline stands in for it. The pictures keep the
  palette of the theme, which follows the forced background: light on black,
  dark on white.
- Voltage sliders are compressed so the interesting range has room (the maps
  in `src/lib/sims/common.ts`), and the voltage axes of the characteristic and
  the map use the same compression, labelled with real voltages.
- Tiles 84 × 56px; what does not fit whole breaks before the unit (the
  channel doping's density) or takes a short name ("Channel"). The
  thermometer is a vertical track with K and °C.
- Nothing but a sidebar, a list or a long text scrolls, and nothing scrolls
  by accident: no element has a scrollbar it does not need, and the page
  itself never moves (`src/lib/no-scroll.ts` puts back what the browser
  shifted to show a focused field, as Safari does above the keyboard). While
  typing, a field the on-screen keyboard would cover lifts the whole page just
  enough to show it with its range below, and the page drops back after;
  Safari alone does not do this reliably on the iPad (the design's
  `keepFieldsAboveKeyboard`).
- Handles at region edges (at least 44px tall) change the logarithmic value
  and move the edge only by a hint; at both ends of the device outwards widens
  the region, inwards narrows it; the transistor's base handle is
  highlighted and moves the base visibly, so a long base looks long; in a low
  device its bar begins below the name of the effect, the area to grab stays. With a
  finger (`pointer-coarse:`) a handle is 44px wide; one at the outer end of
  the device lies wholly inside it, its line on the outer side.
- **No swipe from the screen edge.** Safari and Chrome on phones and tablets
  go back or forward in the history on a swipe from the left or right edge.
  A drag that starts within 28px of an edge on a surface to drag
  (`touch-action: none`: handles, tracks, the device, the map) keeps the
  gesture (`src/lib/edge-swipe.ts`); everywhere else the edge swipe stays.
- **A name is whole or not there.** Where a control's name does not fit
  beside its symbol and field (a narrow column, an open sidebar), it goes
  (`Fit` in `src/components/fit.tsx`), never "Emi…": the swatch and the
  symbol still say what it is, the field names it for screen readers. The
  same for the hint beside the lens tabs; the map's axis titles fall back to
  symbol and unit, a lens's axis title to the part before the comma, and
  names drawn in the device or lens show only where they fit. Values in the
  measurement wrap instead.
- Every slider has a value field, also where there is no room for a name:
  the widths a handle changes are fields in the dimension row (the base as
  "W_B [field] w_B = …", on narrow rows only the field; under a region
  narrower than its value the value moves aside, so that neighbours never
  overlap or leave the row), the speed popover
  types the ratio, the real time of a step and the factor, any value in the
  range, the track then stands between its steps.

## The device

| Meaning | Colour | Form |
| --- | --- | --- |
| Electron, negative charge, n region | `kind-ue-border`, fill `kind-ue` | filled dot, 8px |
| Hole, positive charge, p region | `kind-pr-border`, fill `kind-pr` | ring, 8px |
| Acceptor ion (fixed, negative) | `kind-ue-border` | circle with minus, 18px grid |
| Donor ion (fixed, positive) | `kind-pr-border` | circle with plus, 18px grid |
| Neutral impurity (frozen out) | `ring` | circle with a bound carrier |
| Fermi level, quasi-Fermi levels | `kind-s-border` | dashed |
| Field | `kind-tu-border` | line with a light fill |
| Band edges, characteristics | `foreground` | 2px |
| Metal, wires, contacts, gate | `ring` | fill or line |
| Names in the device (Source, Gate, Drain, n⁺, p substrate) | `foreground` | 12px medium, inside the contacts and regions, over the particles with a halo in the region's fill; "Gate" on the left of the gate, beside the E_ox badge |
| Operating point, current effect, cut, read head | `accent-red` | dot; lines with a dot at the start |
| Light | `warning` as a light fill | cone from the lamp |

- Neutral regions carry the fill of their majority and show their ions at
  30 %; the depletion zone has no fill and shows its ions fully.
- Under the gate the depletion zone's depth follows √ψ_s: at flat band and in
  accumulation there is none, the filled substrate reaches the oxide.
- The depletion zone is drawn wider than to scale (its drawn width grows with
  √(U_D − U)); "Depletion zone stretched" stands beside the lens tabs, the
  real width in the dimension row.
- Magnifier: the number of dots follows the logarithm of the density; minority
  carriers always show one or two dots. The densities lens states the scale
  per carrier ("1 dot ≙ 10¹³ electrons/cm³"): at the bottom of the lens where
  both fit in one line, else in two lines under it, never cut off.
- No particle comes out of nowhere: it enters through a contact, is created as
  a pair (flashing, both partners at the same place) or leaves an impurity;
  it ends at a contact, by recombination with a partner that visibly runs
  towards it (the violet flash begins when the two meet and both are gone,
  never before), or at an impurity. Every pair has exactly one flash, also
  while a voltage has pulled its partners apart, while a slider moves and in
  the pause. The dots follow the logarithm, so in a doped semiconductor often
  only the number of the minority changes: its partner then runs to the
  contact, or comes from there, with its drift. Turned back halfway, those
  already running towards each other still meet, then new pairs come in their
  places, so the carriers at rest are always spread evenly. Every flash is the same quiet ring of
  half a second (1.25px, 80 % at its start, growing from 8 to 22px): amber where
  a pair is created, violet where one recombines, in every simulation and in
  the thought experiment (`FLASH`, `drawFlashes`). Only a new device (material, doping, widths,
  npn/pnp, nFET/pFET) cross-fades the whole picture once.
- The effect badge (pill with a red dot) sits where the effect arises: above
  the depletion zone, above the base, bottom left in the MOSFET;
  always whole, at least 8px inside the device. In a device under 64px high
  (a phone sideways with the guide open) the MOSFET's E_ox badge and the
  wavelength of a glowing junction give way to it, and the arrow of the
  diffusion length wherever it would run through the name.
- A direct semiconductor in forward bias glows at the junction in the colour
  of W_g (dark red for GaAs, blue-violet for GaN) with the wavelength written
  beside it (it opens its formula); Si and Ge show heat instead.
- The transistor's diffusion length is a quiet 1px arrow from the emitter
  side of the neutral base, broken with two strokes when much longer than the
  base; its value shows on hover and opens the formula. The value stands above
  the start of the arrow, in a low device beside it or on it, never on a handle
  or on the name of the effect: those are to grab and to read. Where no such
  place is left, it does not show (`freeSpot`).

## The lens

- One diagram under the device, switched by tabs: bands with quasi-Fermi
  levels and the same particles on the band edges as in the device; field and
  charge (ϱ as boxes with the true ratio of both sides, the thin side of a
  strongly doped region at least 1.5px wide; E as a filled triangle up to its
  exact peak, φ as a line); densities on a log
  scale with n_i dashed and the diffusion lengths as dimensions; the
  transistor's currents ①–④ as a flow picture (side currents enlarged while
  they are below 5 %); the MOSFET across the gate (gate, oxide, substrate over
  depth, small log n and p below) and along the channel.
- The read head (tap or drag in the device, arrow keys) is a red line with a
  dot that runs on through the lens; a small mono badge states what holds
  there (in the metal of a Schottky diode no n, p or W_L; in the insulator both
  are 0 and have no line). In the MOSFET, where the cut is always on, the values always stand in
  a line under the lens, so they never cover the bands or the curves along the
  channel; each value stays on one line with its symbol; where the lens is
  low (under 120px with that line) the picture takes the line. With a mouse,
  hovering shows the same values. In the MOSFET the cut is the read head.
- Shadows: "Shadow" freezes the current settings (parameters and changed
  constants) as a new shadow; its curves lie under lens and chart as thin
  lines (1.5px) in its colour, dashed where the chart's own curve is dashed
  (U_DSsat, n_i), its operating point as a dot. Where the voltage axis depends
  on the band gap, a shadow of another material stands at its real voltages; what
  lies beyond the axis is left out. In the charts a shadow of the other type (npn/pnp,
  nFET/pFET) stands mirrored on the axes of the current one, so that the magnitudes
  compare (a pnp with U_CE = −5 V at +5 V); the lens shows it with its true signs. Never two with
  the same settings (the button is greyed out then and a tap says so), at most
  six. The chevron beside it opens the list: per shadow a colour dot (tap:
  the seven colours grey `ring`, teal, green, amber, violet, blue, orange from
  the data tokens), what differs from now ("U = 600 mV", "as now"), apply its
  settings, delete; "Delete all". New shadows take the first free colour.
  Stored per simulation on the device, not in the link; other open tabs follow.
  The picture is computed again from the settings (the steady state, not a
  moment of a process). Across the gate the state and all shadows share one
  depth, the deepest of them.
- Axes: every chart names both axes with quantity, symbol and unit
  ("Current density j_C in A/cm²", indices set low). The lens: the energy
  "Energy W in eV, 0 at W_F on the left" with numbers on the right, densities
  with their decades, field and charge and the MOSFET along the channel one
  title per row with the largest values of that row (the values themselves,
  not the end of a padded scale), "Position x →" at the bottom. Numbers keep
  14px of height each: in a low lens the steps grow, "0" and the smallest value
  go first. Symbols in the lens (W_F, n, p) are text colours, only their lines
  carry the data colour; W_F, W_Fn, W_Fp and the numbers of the bands move to the other
  side of their line where a band would run through them, and have an edge in the
  card's colour for a low lens without room; n and p stand beside their own line where a neutral
  region begins, between the lines or, with less than 34px there, outside; the
  channel charge Q_K has the colour of its carriers.
  The map names both axis titles with their first and last value.

## Sidebars

Each sidebar starts at its own width and the person drags it wider or
narrower; the width stays on the device (`Panel width` and `storageKey`,
`PANEL_WIDTHS` in `src/lib/layout.ts`): measurement 330px (280–560), map
360px (300–560), guide 340px (280–480). From 1600px two stand side by side
(`usePanels()`), the newer on the right; below one, opening another replaces
it. On iPads upright a sheet from the right (at least 380px), on phones a
page.

- **Measurement**: the chart (its title is the menu, linear/log beside it
  where useful, below on the right when both do not fit; the sidebar never
  scrolls sideways; the operating point red with a dashed line to the axis), the
  effect card (red dot, name, one or two sentences, the page in the notes, up
  to two hints, the specific ones before those that hold almost everywhere,
  `shownHints`), three values that open their formula; the MOSFET adds the
  gate current density through the oxide, a magnitude like E_ox over the
  device. While a process with a stored solution runs (switching, light), the
  current over time fades in above the effect.
- **Map of effects**: one menu "Axes" with the pairs of `mapPairs` ("N_B over
  U_CE", symbols only), the map (cases as light areas, each connected area
  labelled where it has most room around the name, horizontally if it fits,
  else vertically, else not at all; a name the point covers moves aside
  within its area and stays there until it is covered again), the red point
  draggable and keyboard operable, the x value as a red pill at the top, "You
  are here" below. The map uses the same detection as the badge, computed in
  chunks so the bench stays responsive.
  Every case has one fixed colour, and two areas that meet always look
  different, whatever the axes and the settings: neutral `ring` 22 % only for
  the normal case (exhaustion, equilibrium at the junction, active-normal,
  saturation of the MOSFET), breakdown `kind-pr-border` 30 % with avalanche
  hatched, the others `kind-wf-border` 24 %, `kind-tu-border` 26 %,
  `kind-s-border` 28 % or `kind-ue-border` 28 %. Where these do not suffice, a
  case takes the strong shade of one of the five: 45 %, `kind-wf-border` 40 %,
  `kind-tu-border` 48 %. To the red-green blind violet and blue of the same
  strength look alike, orange and green as well, and grey and light teal: only
  cases that hardly ever meet have them, such as compensation and strong
  injection, field plus light and freeze-out, photodiode and Schottky or tunnel.
  Names keep at least 7:1 on all of them.
  The area under the point carries the name shown below, also at 0: an axis
  that starts with "none" begins with a strip computed at 0, and the middle
  cell of a voltage axis is computed at 0 V.
  Cells beyond the limits of the controls stay empty, hatched in
  `muted-foreground` 30 % and labelled "Not simulated here"; the point stops at
  their edge.
- **Limits of the controls**: a slider, a field or the map point stops just
  before a setting the model forbids (`src/lib/limits.ts`), with a toast that
  says why (one at a time); curves of the measurement end there, marks beyond
  it are left out. Another material takes the voltages along, at most to the
  end of their sliders. When constants move the limits, the bench shows the
  nearest allowed setting (without a toast, the settings cover it); the setting
  itself returns with the constant, as long as nobody touches a control. Bench,
  link and a reload always show the same state.
- **Guide**: one step per effect plus the extra opening steps; back and next,
  the text slides in from the side, the sliders glide to the new values and
  the matching lens or chart opens. Wide: in the sidebar. Elsewhere: a compact
  card above the device. The step stays (per simulation, until the page
  reloads) when the guide closes, gives way to another sidebar or the device is
  turned; so do the axes of the map and linear/log of each chart. Whoever
  changes something by hand while the sliders glide takes over: the guide
  stops there. While the measurement is not in view, a step with a chart has a
  button that opens it there (an icon in the row of buttons on the card, where
  the step is then "4/17" if there is no room; with its name in the sidebar);
  closing the measurement leads back to the guide, unless another sidebar was
  opened meanwhile.

## Formula for a value

A popover: name and page, the formula (KaTeX), the same with the current
numbers, the result, and a legend (symbol, meaning, value with unit, whether
parameter, constant or computed; a constant closes it and opens the settings
there, with the focus on its row). Where the settings are a page (phone, iPad
upright), the measurement it came from steps back and returns when they close.
It stays open while sliders move, also by their marks, and updates.

The numbers filled in have three digits like everywhere, and more where three
would give another result: in an exponent and in differences of nearly equal
numbers (`filledDigits`). Where a difference would need more than five, the
popover shows another form of the same quantity if there is one: n and p from
the Fermi level when donors and acceptors cancel in the cold
(`majorityFormula`), j_E from its parts when j_C and j_B cancel
(`emitterFormula`).

The numbers break into one line per term or factor, so that no formula scrolls
sideways, not even at 360px (328px of room); a root over several lines is
written [ … ]^(1/2). Where the approximations of g_m miss the value shown by
more than a tenth (around the threshold), its derivative with the same F(u) as
in I_D stands instead.

## Time

- Every change glides into the new state with the simulation's main time
  (lifetime, transit time). Storage charge and light on/off are real
  time-dependent diffusion, stored so the picture is a pure function of
  simulation time: a step forward and one back give the same picture. It is
  computed in a Web Worker at once (no waiting for the gesture to rest; while
  dragging, each new job replaces the waiting one). Until it arrives (50 to
  700 ms) the picture waits; the process then starts from exactly that picture,
  also when the temperature changes with it or another process still runs.
  The solution also gives the junction voltage over time, and bands and the
  depletion zone follow it: during the storage time the junction stays forward
  biased. When the voltage rises, the density never runs ahead of the gliding
  bands, or the quasi-Fermi levels would plunge out of the picture. When
  temperature or lifetime change with voltage or light (a shadow, a preset),
  voltage, light and a shorter lifetime act at once at the temperature shown:
  light on the densities in full, on the current only up to its new value, the
  lifetime unless the current would then pass both states further than with the
  longer one; densities and current then glide to the new state with the bands.
  What a replaced process still lets flow goes on. The map is
  computed in a worker too.
- The speed button shows the stretch with a decimal prefix ("1 : 50k", "1 : 2G"), during a process on
  desktop also the real time. Its popover (a drawer on phones) holds
  slow motion (1 : 10¹³ … 1 : 1 in steps 1, 2, 5), step size (0.01 … 1 s on
  screen, shown as real time), particles and currents (0.25× … 4×) and
  "Adjust automatically" (keeps the main time on screen between 0.15 and 2 s;
  a running process nobody touches keeps its ratio, and a change that replaces
  it speeds the new one up only when that would take too long, never slows it
  down, so that the ratio does not jump back and forth while dragging). Per
  simulation, stored locally, not in the link.
- Pause stops everything that moves by itself; a slider in pause starts the
  process at 0 and stays there. Lens (also n_i, the occupancy and the
  diffusion lengths), read head, badges and the computed widths (w, w_B) show
  the same moment as the device, and so do its glow with the wavelength: they
  follow from the current. The light of the lamp is a cause, like a slider: it is
  there at once. The particles of a region stay between its shown edges; their
  number glides in two seconds of particle time, and the densities lens states
  the scale of the dots that stand there.
  The formula of a badge gives the result of the settings, with the numbers put
  in. While an edge of a depletion zone moves, bands and potential bend only up
  to it, like field and charge. Space pauses, comma and period step.
- With `prefers-reduced-motion` nothing moves: processes jump to their end,
  particles stand still; the step buttons still go through the last process,
  from its end; the current over time shows while one steps through it.

## Other steps

- **Turning only moves things.** An open popup stays open at its trigger, with what is typed in
  it, and the focus stays on its control: a popup whose trigger goes behind the setup button
  opens that with it, one whose trigger the new step does not show closes. Only a field one types
  in closes where its control goes behind that button (the MOSFET's gate: to the sources) or comes
  back from there; its value applies. A control that is gone hands the focus to what stands for it
  (the lens menu to the tabs, a step button to the speed button, the setup to its button and back),
  else to the device.
- **Phone upright**: the first row of the bench is the time row, as on the
  iPad upright: the setup button left ("Setup" with a wrench and a chevron,
  a drawer), the three step buttons in the middle, the speed button right
  (on narrow phones only the ratio). Device 160px high (128px under 700px height), dimensions, the lens
  as a menu (no tab may run out of the picture) with the shadow icon on the
  right, the lens fills the rest. Low windows give way by the height of the
  bench, not of the window (its content, at a 16px font): under 288px the
  dimension row goes and the device shrinks before the lens (the handles
  still set the widths); the MOSFET, whose third source takes a row more, has its
  device at 96px already under 368px, for the lens. With the guide open, its
  card keeps the title and the first lines of its text (at least 120px): the dimension row goes under
  460px, the lens with its menu under 340px, until the card is closed. Tabs at the bottom (short names), the
  badges and the sources above them in the bar (`ViewControls narrow`). The
  environment, the tiles and the head row are behind the setup button, but
  the MOSFET's gate is a source in the bar (the voltage one sets most):
  first over the whole width, the other two side by side below it; two
  sources always stand side by side, their names giving way (`Fit`). Sources
  without their scale. Measurement and map are pages of their own, the guide
  a card under the time row.
- **Phone sideways** (`short:`): the time controls in the header as on the
  desktop, with their step buttons; the name beside the logo gives way first,
  and where the row still does not hold them (an iPhone Pro, an iPhone SE)
  they stand at the top of the bench, right of the setup button, as on the
  phone upright (on an iPhone SE without the steps, which then sit in the
  speed popover). Never between
  the lens and the sources: time belongs to the top of the screen. Device and lens side by side, both on their own x axis over the
  same device; above the device the setup button (a popover in two columns),
  in line with the lens menu; the shadow button only its icon. The sources
  in one row without their scale, the gate between the other two. With the
  guide open, its card shows the title in the row of its buttons and two lines
  of text; by the height of the bench (as upright) the dimension row goes under
  336px, the badges under 304px, so that device and lens keep their height.
- **Low and wide.** The design's wide step depends on the width alone
  (user decision 2026-12-17; it needed 700px of height, then 600px):
  sidebars from 1024px at any height. Under 700px height (an iPad in
  landscape in Safari with its tab and favourites bars, about 1194 × 667)
  the workbench of the wide step, device and lens as low as their minimum
  heights (96px, 112px). Under 600px (`short:`, an iPad mini there, about
  1133 × 577, or a flat laptop window) the bench of the phone sideways
  (device and lens side by side, the time controls in the header, the setup
  button above the device, the guide in its sidebar) beside the sidebars; in the dimension row a narrow device
  keeps only the base's field.
- **A larger browser font** (the browser's own setting, up to 24px instead
  of 16px): text, fields and the rows that hold them grow with it. What holds
  no text does not: pictures, handles and the icon buttons of the guide card
  keep their size in px (`min(…rem, …px)`), or they would push the controls out
  of the screen. In a row that no longer holds its controls, measured, not at
  a fixed width: first the time controls give way as always (gauge and
  chevron, then the step buttons), then the setup button loses its name and
  keeps the wrench; on the iPad upright the time controls take a row of their
  own, with their steps again. The lens menu falls back to a short name
  ("Across" for "Across the gate"), the guide card leaves out its "Step 3 of
  17", the speed popover becomes one column. In height, as with a low window:
  the lens goes under 9rem of bench on the phone upright; sideways the
  dimension row under 14rem, the badges under 10.5rem and, with the guide
  open, the sources under 15rem and last, under 10.25rem, the text of its card,
  which keeps the row with title and buttons (screen readers still get the
  text), so that device and lens stay in the picture.
  In a low window from 600px on, the benches of the iPad and the desktop give
  way too (`YIELDS` in `arrangements.tsx`), by the height their rows need (a sum of rem and px):
  first the dimension row, then the badges, then the lens with its tabs, last
  the padding of the guide card; the sources always stay in the picture. In
  the environment column the °C go first, then the bulb of the thermometer; its
  track shrinks down to 72px and never lies on the tiles.
- No step ever scrolls the page or the bench: device, lens and the guide card
  shrink before anything overflows (checked down to 500px window height),
  and the bench clips as a last resort.
- **iPad upright** (compact): the stage over the whole width; one row on top
  with the thermometer (horizontal), the tiles, link and reset, and on the
  right the time controls (as in the header on desktop); the head row below;
  above the sources only the badges. Where the row is too narrow (an iPad
  mini, a split view) the time controls give way by measurement and the
  thermometer narrows, below 11rem without °C. Measurement and map as a sheet from the
  right.
- **Desktop**: device and lens grow with the window height; the stage is at
  most 1500px wide. Hover shows values, handles have a resize cursor, every
  control works with the arrow keys.

## Numbers

Three significant digits, powers of ten as superscripts, always with a unit (SI);
ranges in mono. Always European, whatever the interface language: decimal comma
(1,5 V, also in formulas and in the English texts) and integers from 1 000 on grouped
with a narrow space (22 500). Typing follows ISO 80000: comma or point as the
decimal sign, spaces group. The slow-motion ratio uses decimal prefixes (1 : 50k)
to save room.
Besides the design's three sizes, axis numbers and titles (lens, charts, map),
scales and the badges on phones are 11px, subscripts on the canvas 9px.
