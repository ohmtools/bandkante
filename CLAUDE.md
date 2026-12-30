# Bandkante: working notes

What the app is and how it ships: `README.md`. How the code is laid out:
`src/NOTES.md`; read it before touching code.

## Rules

- No physical constant stands as a number in an equation: all are in
  `src/lib/data/constants.json`.
- Symbols follow the lecture notes in texts, formulas and code: W for energies,
  U for voltages, E for the field strength.
- Every axis of every chart names quantity, symbol and unit.
- The repository uses SHA-256 for git objects: workflows clone with `git`, not
  `actions/checkout`.
- Interface texts stand in `src/lib/texts/`, none in a component.
- `src/lib/` is plain TypeScript without Solid; logic belongs there, with a
  test. The linter enforces it.
- Solid 2 is neither React nor Solid 1: read
  `node_modules/solid-js/skills/solid-2.0/SKILL.md` before writing a component.
- What all projects share comes from
  [ohmtools/design](https://github.com/ohmtools/design), the rest is decided in
  `DESIGN.md`. Read both before a visible change. Colours only by their names in
  `src/styles/colors.css`.
- Never edit the design's copies (their first line says so): change the design,
  then `bunx github:ohmtools/design add <name>`.
- Tests stand beside the source: `.test.ts` runs without a browser, `.test.tsx`
  in one. `e2e/` says what the whole app does and knows no file of the source.
  Any message on the console fails a test.
- The name of a browser test says where it runs. `<area>.once.spec.ts` runs
  once, in Chromium: values, texts, links and all else that no browser and no
  device changes. What pointer, keyboard, layout, drawing or storage decide runs
  in Chromium, WebKit and Firefox: `<area>.spec.ts` on desktop and phone,
  `.desktop`, `.phone` or `.sizes`.

## Checks

```sh
bun fmt && bun lint && bun run test --run && bun run build && bun run test:e2e
```

`bun test` and `bun build` are Bun's own commands: always with `run`. Look at
every visible change in the browser, too: 360 and 400 px, 844 × 390, 834 × 1194
and 1440 px, German and English, light and dark.

## Language and comments

- Documents for users are German first with an English version (`README.md`,
  `README.en.md`), changed in the same commit. Everything else is English.
  Interface texts and names already in use outside the repo (storage keys, link
  parameters) are not affected.
- A comment is only for what neither the code nor a test can say, in one or two
  lines, at its code.

## Working with agents

User decisions, in Ultracode, too:

- An agent solves its task, checks it itself and is done. One check of the whole
  comes at the end; what it finds becomes new tasks.
- Never give out the same work twice: sort the tasks by cause and file first.
- With a browser or a build, about one agent per core.
- Fix findings, small ones too, one commit each. "Braucht eine Entscheidung" is
  only for large things, real doubt and what breaks a rule of the user.
- Simple, readable code comes first. What a fix costs shows only once it stands:
  write it, then judge its diff before the commit. If it makes the code clearly
  more complicated for a rare case that does little harm, look for a simpler
  one, else drop it and add the case to `KNOWN_ISSUES.md`.
- Read `KNOWN_ISSUES.md` before looking for bugs: what stands there is left on
  purpose.
- Nobody prints an app. Bad Wi-Fi is common and has to work.

Before fixing a bug:

- Write down in one sentence what shall hold, with a case in which nothing may
  happen. Test both.
- Read why the lines are as they are: `git log -L <from>,<to>:<file>`. A shallow
  clone needs `git fetch --unshallow` first.
- If an earlier fix has already changed the same behaviour, do not patch it
  again: an Opus agent thinks the whole rule through anew.
- A case in `test/reference/` is not changed to suit the code. Only where the
  lecture notes prove it wrong is it corrected, and the commit names the page.
