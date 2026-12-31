<picture>
  <source media="(prefers-color-scheme: dark)" srcset="scripts/og/banner-dark.en.png">
  <img src="scripts/og/banner-light.en.png" alt="Bandkante: interactive semiconductor simulations, from the crystal to the MOSFET">
</picture>

Deutsche Fassung: [README.md](README.md)

# Bandkante

> **Note:** Most of this project was generated with AI: its code, configuration
> and documentation were written with
> [Claude Code](https://claude.com/claude-code).

A web app that simulates semiconductors for the lecture Elektronik 1
(Electronics 1): the crystal in equilibrium, with a voltage and with light, the
pn junction (also as a Zener, tunnel, Schottky and photodiode, solar cell and
LED), the bipolar transistor and the MOSFET.

$$j = j_s\left(e^{U/U_T}-1\right), \qquad j_s = \frac{q D_p p_{n0}}{L_p}+\frac{q D_n n_{p0}}{L_n}$$

You change only what can be changed on a real device: material, doping, widths,
lifetime, voltages, temperature and light. Particles, bands, fields, densities
and characteristics follow at once; processes such as the removal of the stored
charge run in slow motion, with a pause and single steps. There are also a
guide, a map of all effects, and shadows that keep a state for comparison. Every
computed value opens its formula with the numbers filled in, every constant can
be changed, and the link holds the whole state.

The app runs entirely in the browser, can be installed and works offline, in
German and English.

Built with SolidJS 2, TypeScript, Vite, Tailwind and KaTeX. Colours and
components come from the [OhmTools design](https://github.com/ohmtools/design).
How the code is laid out: [`src/NOTES.md`](src/NOTES.md).

## Development

All it takes is [Bun](https://bun.com) 1.5 or later.

```bash
bun install
bunx playwright install chromium webkit firefox   # once, for the tests
bun dev                # development server, http://localhost:3000
bun lint && bun fmt    # check the rules, format
bun run test           # Vitest
bun run test:e2e       # Playwright; build again afterwards before you ship
bun run build          # to dist/client/; subdirectory: BASE_PATH=/bandkante/
bun icons              # app icons from public/logo.svg
bun scripts/og/card.mjs   # banner and preview image for GitHub
```

A Git hook raises the patch version with every commit. To skip it, use
`SKIP_VERSION_BUMP=1` or `--no-verify`.

## Deployment

**Release:** on GitHub Actions → Release → “Run workflow”. `current` publishes
the version in `package.json`, `patch`, `minor` and `major` raise it first. The
workflow runs the tests, sets the tag, builds ZIP and image and links a draft in
its summary: write the description there and press “Publish release”. Or with a
description right away:
`gh workflow run release.yml -f version=minor -F notes=@notes.md`. Never start
with “Draft a new release”: releases are immutable, so the ZIP could no longer
be attached. For a subdirectory, set the repository variable `BASE_PATH`; the
image still has the files at `/`, so the proxy has to strip the prefix and
redirect the address without a slash at the end (in Caddy
`redir /bandkante /bandkante/` and `handle_path /bandkante/*` around
`reverse_proxy`).

**Image:** `ghcr.io/ohmtools/bandkante` contains only the built app and
[static-web-server](https://static-web-server.net) on port 8080 and sends all
headers itself (`static-web-server.toml`). The proxy adds TLS, HSTS and
compression. It is private; log in once with a token that has `read:packages`:

```bash
podman login ghcr.io --username <github-name> --authfile ~/.config/containers/auth.json
```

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
# Podman's helpers count, too; if it is too little, the service restarts
MemoryMax=256M
OOMPolicy=stop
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

Keep the port on `[::1]`, so that the proxy is the only way in. To roll back,
enter a fixed tag (`bandkante:1.2.0`).

## License

BSD-3-Clause, see [LICENSE](LICENSE).
