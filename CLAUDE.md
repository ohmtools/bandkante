# Bandkante — working notes

Simulates semiconductor devices. What the app is, how it is built and shipped: `README.md`. How the code
is laid out and why: `src/NOTES.md`. Read it before touching code and put what concerns more than one
place there, not here.

## Rules

- Logic belongs in `src/lib/`, with a test: no React there but in the design's copies in `ohmtools/` (the
  linter sees to it), and no texts. Interface texts stand in `src/messages.ts` (`en` has the type of `de`),
  the long lists in `src/texts/`; what puts texts together is in `src/i18n.ts`.
- No physical constant stands as a number in an equation: all are in `src/lib/constants.ts`.
- Only checked values reach the state from a link or storage (`validParams`, `validChanges`,
  `readShadows`).
- A name is whole or not there, never "Emi…": `Fit` instead of `truncate`.
- Every axis of every chart names quantity, symbol and unit.
- The repository uses SHA-256 for git objects: `git init --object-format=sha256`; workflows clone with
  `git`, not `actions/checkout`.

## Design

What all projects share comes from [ohmtools/design](https://github.com/ohmtools/design), the rest is
decided here, in `DESIGN.md`. Read both before a visible change.

- Never edit the copies: `components.json`, `src/styles/ohmtools.css`, `src/components/ohmtools/`,
  `src/lib/ohmtools/`, `src/components/ui/` (except `slider`). Change the design, then
  `npx --yes github:ohmtools/design add <name>`; CI checks them.
- Build from its element groups (`AppShell`, `Views`, `Panel`, `Area`, `Popup`, `toast()`), not from
  single elements.
- Every step is one viewport tall: the page never scrolls, a region that scrolls is `relative`.
- The language follows the browser; its only switch is in the settings.

## Checks

```sh
npm run lint && npm test && npm run build && npm run test:e2e
```

`test:e2e` drives the built app in Chromium (`e2e/`): a new flow gets a test there.

Every visible change in the browser, too: 360 and 400 px, 844 × 390, 834 × 1194, 1194 × 834, 1440 and
1920 px, German and English, light and dark; also with the keyboard alone and with `prefers-reduced-
motion`.

## Language and comments

Rules for every OhmTools repo: `CONVENTIONS.md` in ohmtools/design. In short:

- Documents for users are German first with an English version (`README.md`, `README.en.md`), changed
  in the same commit.
- Code, comments, tests and script output are English. Interface texts and names already in use outside
  the repo (storage keys, link parameters, file formats) are not affected.
- A remark about a piece of code is a comment at that code, not a line in `NOTES.md` or `CLAUDE.md`. Only
  what neither the code nor a test can say, in one or two lines.

## Working with agents

User decisions, in Ultracode, too:

- An agent solves its task, checks it itself and is done. No second agent checks it. One check of the
  whole comes at the end; what it finds becomes new tasks.
- Never give out the same work twice: sort the tasks by cause and file first.
- Look at the machine first (`nproc`, `free -g`): with a browser or a build, about one agent per core.
- Fix findings, small ones too, one commit each. "Braucht eine Entscheidung" is only for large things,
  real doubt and what breaks a rule of the user.
- Known, not to be solved now: browser checks take the most time, every agent scripts its own.
