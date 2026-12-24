<picture>
  <source media="(prefers-color-scheme: dark)" srcset="scripts/og/banner-dark.png">
  <img src="scripts/og/banner-light.png" alt="Bandkante: Halbleiter interaktiv simuliert, vom Kristall bis zum MOSFET">
</picture>

English version: [README.en.md](README.en.md)

# Bandkante

> **Hinweis:** Dieses Projekt wurde größtenteils mit KI generiert: Code, Konfiguration und
> Dokumentation sind mit [Claude Code](https://claude.com/claude-code) entstanden.

Web-App mit vier interaktiven Simulationen zu Halbleitern für die Vorlesung Elektronik 1, etwa
zur Kennlinie der Diode:

$$j = j_s\left(e^{U/U_T}-1\right), \qquad j_s = \frac{q D_p p_{n0}}{L_p}+\frac{q D_n n_{p0}}{L_n}$$

Man verändert nur, was man am echten Bauelement auch verändern könnte (Material, Dotierungen,
Weiten, Rekombinationszentren, Spannungen, Temperatur, Licht), und sieht sofort Teilchen, Bänder,
Felder, Dichten und Kennlinien. Läuft komplett im Browser, als PWA installierbar und offline
nutzbar, auf Deutsch und Englisch (nach der Sprache des Browsers). Vier Simulationen: ein
Halbleiterkristall im Gleichgewicht und mit Spannung oder Licht, der pn-Übergang (samt Z-,
Tunnel-, Schottky-, Fotodiode, Solarzelle und LED), der Bipolartransistor (npn und pnp) und der
MOSFET (nFET und pFET, Anreicherung und Verarmung). Jede zeigt das Bauelement in einem Stromkreis,
darunter eine Linse (Bänder, Feld, Dichten …) über derselben x-Achse, dazu eine Messung mit
Kennlinien, eine Landkarte der Effekte und eine Anleitung; jeder berechnete Wert öffnet seine Formel
mit eingesetzten Zahlen. Vorgänge wie das Abfließen der Speicherladung laufen in einstellbarer
Zeitlupe, mit Pause und Einzelschritten. Schatten frieren Einstellungen zum Vergleich ein (mehrere,
in eigenen Farben, wieder anwendbar). Jede Konstante (Naturkonstanten, Materialwerte,
Modellwerte, Schwellen der Effekt-Erkennung) lässt sich in den Einstellungen ändern; der Zustand
steht im Link.

Vite + React 19 + TypeScript, shadcn/ui (`base-vega`, Base UI), Tailwind v4, KaTeX. Das
Erscheinungsbild folgt dem [OhmTools-Design](https://github.com/ohmtools/design)
(`components.json`, das Stylesheet `src/styles/ohmtools.css` und die Komponenten in
`src/components/ohmtools/`, `src/components/ui/` (bis auf `slider`) und `src/lib/ohmtools/`
kommen von dort, geholt mit `npx --yes github:ohmtools/design add …`; die CI prüft, dass sie
unverändert sind). Texte der Oberfläche: `src/messages.ts`. Kern: `src/lib/constants.ts` (Register
aller Konstanten), `src/lib/physics/` (gemeinsame Gleichungen und Löser), `src/lib/sims/` (je
Simulation ein Modell und die Erkennung der Effekte), `src/lib/effects.ts` (wo jeder Effekt im
Parameterraum liegt), `src/lib/formulas.ts` (Formel zum Wert), `src/lib/particles.ts` (Teilchen als
reine Funktion der Zeit).

## Entwicklung

```bash
npm install
npm run dev       # Entwicklungsserver
npm test          # Vitest
npm run lint      # oxlint
npm run build     # nach dist/ (Unterverzeichnis: BASE_PATH=/bandkante/ npm run build)
npm run test:e2e  # Playwright im gebauten dist/ (einmalig: npx playwright install --only-shell chromium)
npm run icons     # App-Symbole (PNG) aus public/logo.svg
```

`npm install` richtet einen Git-Hook ein, der bei jedem Commit die Patch-Version erhöht
(`scripts/bump-version.mjs`); sie steht in den Einstellungen unter „Über“. Überspringen: `SKIP_VERSION_BUMP=1` oder
`--no-verify`. Eine von Hand geänderte Version bleibt. Automatische Merge-Commits behalten die
Version: dafür ruft git keinen `pre-commit`-Hook auf. Auch `git revert` nicht: es nimmt die Version mit
zurück, danach die Version in `package.json` und `package-lock.json` von Hand über die letzte vergebene
anheben (`npm version <version> --no-git-tag-version`).

`node scripts/og/card.mjs` zeichnet die Bilder für GitHub nach dem OhmTools-Design: das Banner
oben in dieser Datei (`scripts/og/banner-dark.png` und `banner-light.png`, je Farbschema eins) und
das Vorschaubild `scripts/og/social-preview.png` (1280×640, Logo, Name und das Bänderdiagramm eines pn-Übergangs); das
Vorschaubild wird von Hand in den Repository-Einstellungen unter „Social preview“ hochgeladen.
Das Skript braucht den Befehl `web-shot` im `PATH` (Headless Chromium, kein npm-Paket; Aufruf:
`web-shot -t -s BREITExHÖHE quelle.svg ziel.png`). Ohne ihn bricht es nach dem ersten SVG ab;
jeder Screenshot eines SVGs mit Chromium in dessen Größe und transparentem Hintergrund ergibt
dasselbe Bild.

## Deployment

Ein Release startet man auf GitHub: Actions → Release → „Run workflow“. `current` veröffentlicht die
Version aus `package.json` oder, wenn es sie schon als Release gibt, die nächste Patch-Version;
nach einem Pre-release das nächste (`1.3.0-rc.1` → `1.3.0-rc.2`), erst `patch` macht daraus `1.3.0`.
`patch`, `minor` und `major` erhöhen sie vorher, der Workflow committet die neue Version auf `main`.
Er testet, setzt den Tag `v<version>`, baut `bandkante-<tag>.zip` und das Image
`ghcr.io/ohmtools/bandkante` (`<tag>`, `1.2`, `latest`) und verlinkt dann in der Zusammenfassung des
Laufs einen Release-Entwurf: dort die Beschreibung schreiben und „Publish release“ drücken. Das Feld
`notes` bleibt dort leer: es verschluckt Zeilenumbrüche, und mit nur einer Zeile bleibt es immer
beim Entwurf. Mehrzeiliges Markdown aus einer Datei veröffentlicht der Workflow selbst als
Beschreibung: `gh workflow run release.yml -f version=minor -F notes=@notes.md` (im Absatz keine
Zeilenumbrüche, GitHub zeigt sie an). Nie mit „Draft a new release“ auf der Releases-Seite anfangen:
Releases sind unveränderlich, das ZIP ließe sich nicht mehr anhängen. Das Image ist schon vor dem
Veröffentlichen da. Für ein Unterverzeichnis die Repository-Variable `BASE_PATH` setzen; das Image
liefert weiterhin unter `/` aus, der Proxy muss das Präfix also entfernen (Caddy: `handle_path`).

Das Image enthält nur `dist/` und [static-web-server](https://static-web-server.net) auf Port
8080, läuft als `nobody` und sendet alle Header selbst (CSP, COOP/COEP/CORP,
Permissions-Policy, Caching; siehe `static-web-server.toml`). Der Proxy ergänzt TLS, HSTS und
Komprimierung.

Rootless-Quadlet in `~/.config/containers/systemd/`, `bandkante.network`:

```ini
[Network]
```

`bandkante.container`:

```ini
[Container]
Image=ghcr.io/ohmtools/bandkante:latest
AutoUpdate=registry
PublishPort=[::1]:8080:8080
# Eigenes Netz; sonst wird die Gastadresse von pasta verwendet, was verwirren kann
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
systemctl --user enable --now podman-auto-update.timer   # tägliche Updates
```

Caddy:

```caddyfile
bandkante.example.org {
	encode zstd gzip
	header ?Strict-Transport-Security "max-age=63072000; includeSubDomains"
	reverse_proxy [::1]:8080
}
```

Den Port auf `[::1]` lassen, der Proxy ist der einzige Zugang. Rollback: festen Tag
eintragen (`bandkante:1.2.0`).

## Lizenz

BSD-3-Clause, siehe [LICENSE](LICENSE).
