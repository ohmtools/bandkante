# Bandkante – Hinweise für Claude Code

Was die App ist, wie sie gebaut und ausgeliefert wird: `README.md`.

## Design

Gehört zur OhmTools-Familie: https://github.com/ohmtools/design, Regeln in dessen
DESIGN.md. Von dort kommt nur, was alle Projekte teilen: das Farbschema (Farben nur
über dessen Tokens, Rot `accent-red` als Markenfarbe), die geteilten Komponenten für
alles, was sich öffnet, schließt und navigiert, das Abstandsraster, die drei Schriftgrößen,
keine Großbuchstaben, keine scharfen Ecken und das Logo. Das eigene Aussehen dieser App (Werkbank,
Bauelement, Linsen, Diagramme) steht in `DESIGN.md` hier und wird hier entschieden. Vor jeder
sichtbaren Änderung beide lesen.

- `src/index.css` ist die Vorlage aus `shadcn/index.css` des Design-Repos: sie importiert
  `src/styles/ohmtools.css` und fügt nur Eigenes an (`font-math`, keine ungewollten Übergänge bei
  `prefers-reduced-motion`). `components.json`, `src/styles/`, `src/components/ohmtools/`,
  `src/lib/ohmtools/` und `src/components/ui/` (bis auf `slider`, aus faltung) sind Kopien aus dem
  Design-Repo (`npx --yes github:ohmtools/design add <name>…`, erste Zeile nennt die Quelle); nie hier
  bearbeiten, eine Änderung kommt zuerst ins Design, dann `add --force`. Die CI prüft sie mit
  `ohmtools-design check`, oxlint lässt sie aus.
- Die Oberfläche besteht aus den Elementgruppen des Designs (DESIGN.md, „Which group“): `AppShell`
  außen (Header mit Logo und Name, rechts breit und quer zuerst die Zeitsteuerung, die `SimRoot` per
  Portal in den Platz aus `App` setzt (quer nur, solange die Zeile sie samt Schritten hält: `useHeaderTimeLevel`, sonst oben in der Werkbank neben „Aufbau“; wie knapp sie steht, wird gemessen, nicht an festen Breiten; hochkant
  steht sie oben rechts in der Werkbank, auf dem Telefon neben dem Knopf „Aufbau“), dann „Konstanten geändert“ bzw. „Ergebnisse unzuverlässig“, die
  Voreinstellungen (`src/lib/presets.ts`, Menü), die Knöpfe der Seitenleisten Messung, Landkarte, Anleitung,
  Einstellungen zuletzt; der Header bleibt einzeilig, siehe
  `DESIGN.md`). Die vier
  Simulationen (`src/lib/sims.ts`) sind `Views`: ab `compact:` Tabs im Header, auf dem Telefon in der
  Leiste unten (kurze Namen). Messung, Landkarte und Anleitung sind `Panel` mit `usePanels()`
  (breit Seitenleisten, deren Breite man zieht: `PANEL_WIDTHS` in `src/lib/layout.ts` gibt nur Anfang,
  Minimum und Maximum, die gezogene Breite bleibt auf dem Gerät; ab 1600 px zwei nebeneinander, sonst eine;
  „Konstanten geändert“ öffnet die Einstellungen mit `showSection('constants')`); die Anleitung steht unter `wide:` als Karte über dem Bauelement, damit die
  Werkbank bedienbar bleibt. Einstellungen sind `Area` (Allgemein, Konstanten, Über). Alles, was sich
  an einem Ding öffnet (Material, Lebensdauer, Photonenenergie, Kanaldotierung, Formel zum Wert,
  Geschwindigkeit, Diagramm und Achsen wählen), ist `Popup`.
- Ein Name steht ganz da oder gar nicht, nie „Emi…“: `Fit` (`src/components/fit.tsx`) statt
  `truncate`, im Canvas nur zeichnen, was passt.
- Jede Stufe ist eine Ansicht hoch, die Seite scrollt nie (auch nicht in Safari: `src/lib/no-scroll.ts`;
  `wide:` hängt nur an der Breite: unter 600 px Höhe (`short:`) die Werkbank des Telefons quer neben den Seitenleisten;
  was bei großer Browser-Schrift zuerst weicht, wird gemessen: `pickTimeRow`; siehe `DESIGN.md`). Jeder Bereich, der scrollt, ist
  `relative` (DESIGN.md, „App shell“). Seitenabstand `GUTTER` aus `src/lib/layout.ts`.

## Aufbau

- `src/lib/` enthält kein React und keine Texte. `constants.ts` ist das Register aller Konstanten
  (Standardwert, Einheit, feste Grenzen, Vertrauensbereich, Quelle); keine physikalische Konstante
  steht als Zahl in einer Gleichung. `physics/` sind die gemeinsamen Gleichungen und Löser,
  `sims/` die vier Modelle (reine Funktionen: Parameter und Konstanten hinein, Zustand heraus) samt
  Erkennung der Fälle und Hinweise. `effects.ts` nennt für jeden Effekt K1.1 bis K5.15 die Parameter,
  die ihn auslösen: dieselben benutzen die Tests und die Anleitung.
- `limits.ts`: Grenzen der Regler. Verboten ist, was das Bauelement zerstörte (Stromdichte, Feld im
  Oxid) oder was das Skript nicht bespricht (Durchgriff, Zener-Durchbruch am Kollektor, Substratdiode
  in Durchlass …); `restrict` hält einen Regler davor an, die Landkarte schraffiert solche Zellen,
  Kennlinien enden dort. Ausgangszustände, Voreinstellungen und jeder Effekt liegen innerhalb (Tests).
  `App` merkt sich den Wunsch (`paramsBy`) und zeigt, was davon gilt (`params`, abgeleitet mit `sanitize`):
  so gelten geänderte Konstanten, Links, Voreinstellungen und Schatten ohne eigene Prüfung.
- `shadows.ts`: Schatten sind gemerkte Einstellungen (Parameter und geänderte Konstanten) mit Farbe;
  nie zwei mit denselben Einstellungen (Test in `shadows.test.ts`). Einstellungen vergleicht
  `sameValue` (`params.ts`), nie `===`: Pfeilschritte lassen einen Rundungsrest. Das Bild rechnet die Werkbank neu.
- Aus Link und Speicher kommt nur Geprüftes in den Zustand (`validParams`, `validChanges`, `readShadows`).
  Schatten und Konstanten folgen den anderen Tabs (`onOtherTab`): beim Ändern speichern, nie im Effekt.
- Jede Achse jedes Diagramms trägt Größe, Formelzeichen und Einheit (`m.axis`, Linsen über
  `src/sims/axes.ts`); ein neues Diagramm auch.
- `frame.ts`, `view.ts`, `process.ts`, `transient.ts`, `particles.ts`, `plans.ts` und `draw/` machen
  das Bild: Profile über der Bildschirm-Position, ein Vorgang je Änderung (gespeicherte Lösungen der
  zeitabhängigen Diffusion), Teilchen als reine Funktion der Uhr. Kein Teilchen kommt aus dem Nichts
  (Test in `process.test.ts`), jedes Paar hat genau einen Ring (`particles.test.ts`). Was die Linse aus dem Zustand zeichnet und mit T, τ oder U gleitet, steht in
  `scalars` des Bilds (`view.ts`), nie aus dem Endzustand (Test „at the start everything is as before“).
- Schwere Rechnungen laufen im Web Worker (`worker.ts`, Zugang über `compute.ts`): die gespeicherten
  Lösungen (`stored.ts`) und die Landkarte (`mapgrid.ts`), beide über `models.ts` ohne Oberfläche. Bis
  eine Lösung da ist, wartet das Bild; Bänder und RLZ folgen dann der Spannung am Übergang aus der Lösung
  (`zoneProgress` in `process.ts`).
- `src/sims/` verbindet je Simulation Modell und Werkbank (Werte, Marken, Diagramme, Zeichnen);
  `src/components/bench/` ist die Werkbank: `SimRoot` rechnet und baut ihre Stücke, jedes genau einmal
  (`usePieces`), `arrangements.tsx` ordnet dieselben Stücke je Stufe an. Ein Stück nie je Stufe neu bauen: beim
  Drehen zieht sein Element um, und Offenes, Getipptes und der Fokus bleiben (den Rest regeln `setup.ts`,
  `FocusRelay` und `bench-focus.ts`). `measurement.tsx`, `map.tsx`, `guide.tsx` und
  `constants-settings.tsx` sind die Seitenleisten und der Abschnitt der Einstellungen.
- Ein neuer Effekt: Erkennung im Modell, Eintrag in `effects.ts`, Text in `src/texts/effects.ts`
  (de und en); ein Hinweis, der fast überall gilt, kommt in `effects.ts` nach `GENERIC` (die Karte zeigt
  zwei, die besonderen zuerst: `shownHints`). Eine neue Konstante: Eintrag im Register, Name in `src/texts/names.ts`; der Test
  „every constant changes at least one result“ verlangt, dass eine Rechnung sie benutzt.

## Sprache und Kommentare

Regeln für alle OhmTools-Repos: https://github.com/ohmtools/design, `CONVENTIONS.md`. Kurz:

- Dokumente für Nutzer (README und Ähnliches) zuerst auf Deutsch, dazu eine englische Zweitversion:
  `README.md` und `README.en.md`, gleicher Inhalt, immer im selben Commit geändert.
- Code komplett auf Englisch: Bezeichner, Kommentare, Testnamen, Skriptausgaben, Konfiguration,
  Workflows. Ausgenommen sind Texte der Oberfläche und Namen, die außerhalb des Repos schon benutzt
  werden (Speicherschlüssel, Parameter im Link).
- Kommentare minimal: Der Code erklärt sich selbst (Namen, Typen, kleine Funktionen). Dass etwas auf
  eine bestimmte Weise gebaut ist, hält ein Test fest, dessen Name den Grund nennt. Ein Kommentar
  bleibt nur, wo beides nicht geht (Umweg um einen Browserfehler, Quelle einer Formel, Direktive),
  in ein bis zwei Zeilen.

## Arbeiten mit Agenten

Entscheidungen des Nutzers (24.12.2026) für alle OhmTools-Repos. Sie gelten auch in Modi, die mehr
Gründlichkeit verlangen (Ultracode).

- **Nichts doppelt prüfen.** Ein Agent bekommt eine Aufgabe, löst sie, stellt selbst sicher, dass sie
  gelöst ist, und ist fertig. Kein zweiter Agent prüft seine Arbeit. Ist alles beisammen, folgt eine
  Gesamtprüfung; was sie findet, wird auf demselben Weg zu neuen Aufgaben.
- **Nichts doppelt vergeben.** Aufgaben vor dem Start nach Ursache und Datei sortieren, damit nie
  zwei Agenten an derselben Sache arbeiten.
- **Nur so viele Agenten, wie der Rechner trägt.** Vorher Kerne und Speicher ansehen (`nproc`,
  `free -g`). Mit Browser oder Build ist das etwa ein Agent pro Kern, mehr bremsen sich nur
  gegenseitig aus.
- **Erst beheben, dann fragen.** Auch kleine Funde zählen, die App soll robust sein. Beheben, ein
  Commit pro Fund, damit der Nutzer ihn wieder entfernen kann. „Braucht eine Entscheidung“ ist nur für
  Größeres, für echte Zweifel und für das, was gegen eine Regel des Nutzers verstößt.
- Bekannt und so belassen: Prüfungen im Browser brauchen die meiste Zeit, weil jeder Agent dafür
  eigene Skripte schreibt.

## Sprachen der Oberfläche

Deutsch und Englisch nach dem Browser; der einzige Umschalter sind die Tabs in den Einstellungen.
Alle Texte stehen in `src/messages.ts` (`en` hat denselben Typ wie `de`), die langen Listen in
`src/texts/`. Ein Sprachwechsel lädt neu (`src/i18n.ts`); ohne Speicher bleibt die Sprache, eine Meldung sagt es. Formelzeichen folgen dem Skript, auch im
Englischen: W für Energien, U für Spannungen, E für die Feldstärke. Zahlen und Einheiten sind in beiden
Sprachen europäisch (Dezimalkomma, schmales Leerzeichen zwischen den Tausendern, SI): `src/lib/format.ts`
kennt keine Sprache. Seitenangaben „S. 115“ stehen in
`effects.ts` und `formulas.ts`, die Oberfläche übersetzt „S.“ und „Zusatz …“.

## Prüfen

Nach jeder Änderung `npm run lint`, `npm test`, `npm run build`, dann im Browser bei 360 und 400 px
Breite, quer (844 × 390), auf dem iPad hochkant (834 × 1194) und quer (1194 × 834) und bei 1440 und
1920 px, auf Deutsch und Englisch, hell und dunkel; auch nur mit der Tastatur und mit
`prefers-reduced-motion`.

## Repository

Das GitHub-Repository nutzt SHA-256 für Git-Objekte: lokal `git init --object-format=sha256`; in
den Workflows klont `git` selbst, weil `actions/checkout` das Format nicht holen kann.
Eine Version mit Bindestrich (`1.3.0-rc.1`, in `package.json` gesetzt) wird ein Pre-release ohne
`latest`-Image.
