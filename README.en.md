<picture>
  <source media="(prefers-color-scheme: dark)" srcset="scripts/og/banner-dark.png">
  <img src="scripts/og/banner-light.png" alt="Bandkante: interactive semiconductor simulations, from the crystal to the MOSFET">
</picture>

Deutsche Fassung: [README.md](README.md)

# Bandkante

> **Note:** Most of this project was generated with AI: code, configuration and documentation were
> written with [Claude Code](https://claude.com/claude-code).

A web app with four interactive semiconductor simulations for the lecture Elektronik 1 (Electronics 1),
covering for example the characteristic of the diode:

$$j = j_s\left(e^{U/U_T}-1\right), \qquad j_s = \frac{q D_p p_{n0}}{L_p}+\frac{q D_n n_{p0}}{L_n}$$

You only change what you could also change on a real device (material, doping, widths,
recombination centres, voltages, temperature, light) and immediately see particles, bands, fields,
densities and characteristics. It runs entirely in the browser, can be installed as a PWA and works
offline, in German and English (following the browser's language). There are four simulations: a
semiconductor crystal in equilibrium and with voltage or light, the pn junction (including Zener,
tunnel, Schottky and photodiode, solar cell and LED), the bipolar transistor (npn and pnp) and the
MOSFET (nFET and pFET, enhancement and depletion). Each one shows the device in a circuit, below it a
lens (bands, field, densities …) over the same x axis, plus a measurement with characteristics, a map
of the effects and a guide; every computed value opens its formula with the numbers filled in.
Processes such as the removal of the stored charge run in adjustable slow motion, with pause and
single steps. Shadows freeze settings for comparison (several of them, each in its own colour, ready
to be applied again). Every constant (natural constants, material values, model values, thresholds of
the effect detection) can be changed in the settings; the state is kept in the link.

Vite + React 19 + TypeScript, shadcn/ui (`base-vega`, Base UI), Tailwind v4, KaTeX. The look follows
the [OhmTools design](https://github.com/ohmtools/design) (`components.json`, the stylesheet
`src/styles/ohmtools.css` and the components in `src/components/ohmtools/`, `src/components/ui/`
(except `slider`) and `src/lib/ohmtools/` come from there, fetched with
`npx --yes github:ohmtools/design add …`; the CI checks that they are unchanged). Interface texts:
`src/messages.ts`. Core: `src/lib/constants.ts` (register of all constants), `src/lib/physics/`
(shared equations and solvers), `src/lib/sims/` (one model per simulation and the detection of the
effects), `src/lib/effects.ts` (where each effect lies in the parameter space), `src/lib/formulas.ts`
(the formula behind a value), `src/lib/particles.ts` (particles as a pure function of time).

## Development

```bash
npm install
npm run dev       # development server
npm test          # Vitest
npm run lint      # oxlint
npm run build     # to dist/ (subdirectory: BASE_PATH=/bandkante/ npm run build)
npm run test:e2e  # Playwright on the built dist/ (once: npx playwright install --only-shell chromium)
npm run icons     # app icons (PNG) from public/logo.svg
```

`npm install` sets up a Git hook that raises the patch version with every commit
(`scripts/bump-version.mjs`); the version is shown in the settings under “About”. To skip it, use
`SKIP_VERSION_BUMP=1` or `--no-verify`. A version changed by hand is kept.
Automatic merge commits keep the version: git runs no `pre-commit` hook for them. Nor does it for
`git revert`, which takes the version back, too: afterwards raise the version in `package.json` and
`package-lock.json` by hand above the last one used (`npm version <version> --no-git-tag-version`).

`node scripts/og/card.mjs` draws the images for GitHub following the OhmTools design: the banner at
the top of this file (`scripts/og/banner-dark.png` and `banner-light.png`, one per colour scheme) and
the preview image `scripts/og/social-preview.png` (1280×640: logo, name and the band diagram of a pn
junction); the preview image is uploaded by hand in the repository settings under “Social preview”.
The script needs the command `web-shot` in the `PATH` (headless Chromium, not an npm package; call:
`web-shot -t -s WIDTHxHEIGHT source.svg target.png`). Without it, it stops after the first SVG; any
screenshot of an SVG taken with Chromium at its size and with a transparent background gives the same
image.

## Deployment

A release is started on GitHub: Actions → Release → “Run workflow”. `current` publishes the version
in `package.json` or, if that one already has a release, the next patch version; after a
pre-release the next one (`1.3.0-rc.1` → `1.3.0-rc.2`), only `patch` turns it into `1.3.0`. `patch`,
`minor` and `major` raise it first, and the workflow commits the new version to `main`. It runs the tests,
sets the tag `v<version>`, builds `bandkante-<tag>.zip` and the image `ghcr.io/ohmtools/bandkante`
(`<tag>`, `1.2`, `latest`) and then links a draft release in the summary of the run: write the
description there and press “Publish release”. The field `notes` stays empty there: it drops line
breaks, and a single line always ends as a draft. Markdown of several lines from a file is published
by the workflow itself as the description:
`gh workflow run release.yml -f version=minor -F notes=@notes.md` (no line breaks inside a
paragraph, GitHub shows them). Never start with “Draft a new release” on the Releases page: releases
are immutable, so the ZIP could no longer be attached. The image is available even before the
release is published. For a subdirectory, set the repository variable `BASE_PATH`; the image still
serves from `/`, so the proxy has to strip the prefix (Caddy: `handle_path`).

The image contains only `dist/` and [static-web-server](https://static-web-server.net) on port 8080,
runs as `nobody` and sends all headers itself (CSP, COOP/COEP/CORP, Permissions-Policy, caching; see
`static-web-server.toml`). The proxy adds TLS, HSTS and compression.

Rootless Quadlet in `~/.config/containers/systemd/`, `bandkante.network`:

```ini
[Network]
```

`bandkante.container`:

```ini
[Container]
Image=ghcr.io/ohmtools/bandkante:latest
AutoUpdate=registry
PublishPort=[::1]:8080:8080
# A network of its own; otherwise pasta's guest address is used, which can be confusing
Network=bandkante.network

ReadOnly=true
NoNewPrivileges=true
DropCapability=ALL
User=65534
Group=65534

[Service]
Restart=always
MemoryMax=64M
CPUQuota=10%
TasksMax=32

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload && systemctl --user start bandkante
systemctl --user enable --now podman-auto-update.timer   # daily updates
```

Caddy:

```caddyfile
bandkante.example.org {
	encode zstd gzip
	header ?Strict-Transport-Security "max-age=63072000; includeSubDomains"
	reverse_proxy [::1]:8080
}
```

Keep the port on `[::1]`: the proxy is the only way in. To roll back, enter a fixed tag
(`bandkante:1.2.0`).

## License

BSD-3-Clause, see [LICENSE](LICENSE).
