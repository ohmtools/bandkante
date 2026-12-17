// Vorschaubild und Banner für GitHub nach dem ohmtools-Design (specs/icons.md, „Link preview“
// und „Banner“): der Grund, ein 8 px hoher roter Streifen oben, das Logo (`public/logo.svg`), der
// Name in Geist halbfett, der Untertitel und das Bänderdiagramm eines pn-Übergangs in den Farben
// der Werkbank (DESIGN.md, „The device“: Bandkanten in der Textfarbe, das Fermi-Niveau violett
// gestrichelt, Elektronen als blaue Punkte, Löcher als orange Ringe, die neutralen Gebiete in der
// Farbe ihrer Majorität, die Raumladungszone ohne). Schreibt das SVG jedes Bilds neben dieses Skript und rendert es mit `web-shot` (Headless
// Chromium):
// - `social-preview.png`: 1280×640, OLED-Schwarz; wird von Hand in den
//   Repository-Einstellungen unter „Social preview“ hochgeladen.
// - `banner-dark.png`, `banner-light.png`: der Kopf von `README.md`, 1280×400 in doppelter
//   Größe, je Farbschema eins (`<picture>`): eine Karte mit runden Ecken und dem Rand des Themas.
// Von Hand nach einer Änderung am Design: `node scripts/og/card.mjs`, die PNGs committen.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

const here = import.meta.dirname
const root = path.resolve(here, '../..')
const font = path.relative(
  here,
  path.join(root, 'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2'),
)

// Die Farben des Themas (`src/styles/ohmtools.css`).
const themes = {
  dark: {
    ground: '#000000',
    border: '#1F1F1F',
    text: '#FAFAFA',
    muted: '#A3A3A3',
    ring: '#525252',
    shadow: 0.32,
    n: ['#0D1F3C', '#2563EB'],
    p: ['#4A1A04', '#F97316'],
    fermi: '#7C3AED',
  },
  light: {
    ground: '#FFFFFF',
    border: '#E5E5E5',
    text: '#0A0A0A',
    muted: '#737373',
    ring: '#A3A3A3',
    shadow: 0.14,
    n: ['#EFF6FF', '#3B82F6'],
    p: ['#FFEDD5', '#EA580C'],
    fermi: '#8B5CF6',
  },
}

// Das Logo, beschnitten wie im Header (`Logo`): auf hellem Grund wird die Tinte dunkel und der
// Schatten schwächer, wie bei allen Zeichen des Designs.
const logo = fs.readFileSync(path.join(root, 'public', 'logo.svg'), 'utf8')
function glyph(t, x, y, size) {
  let svg = logo.replace(/viewBox="[^"]*" width="512" height="512"/, 'viewBox="78 76 356 356"')
  if (t === themes.light) {
    svg = svg
      .replace('stop-color="#FFFFFF"/><stop offset="1" stop-color="#DBDBDB"', 'stop-color="#333333"/><stop offset="1" stop-color="#0A0A0A"')
      .replace('opacity="0.32"', `opacity="${t.shadow}"`)
  }
  const href = `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`
  return `<image x="${x}" y="${y}" width="${size}" height="${size}" href="${href}"/>`
}

// Ein pn-Übergang im Gleichgewicht: links p, rechts n, dazwischen die Raumladungszone. Die
// Bänder biegen sich um 0,7 der Bandlücke, das Fermi-Niveau liegt waagrecht, links nah am
// Valenzband, rechts nah am Leitungsband.
function bands(t, box) {
  const right = box.x + box.w - 52
  const bottom = box.y + box.h - 36
  const gap = (box.h - 102) / 1.7
  const wc = [box.y + 36, box.y + 36 + 0.7 * gap]
  const fermi = wc[0] + 0.85 * gap
  const [xl, xr] = [box.x + (right - box.x) * 0.38, box.x + (right - box.x) * 0.62]
  const edge = (y0, y1) => `M${box.x} ${y0}H${xl}C${(xl + xr) / 2} ${y0} ${(xl + xr) / 2} ${y1} ${xr} ${y1}H${right}`
  const out = []
  // Neutrale Gebiete in der Farbe ihrer Majorität
  out.push(`<rect x="${box.x}" y="${box.y}" width="${xl - box.x}" height="${bottom - box.y}" rx="10" fill="${t.p[0]}"/>`)
  out.push(`<rect x="${xr}" y="${box.y}" width="${right - xr}" height="${bottom - box.y}" rx="10" fill="${t.n[0]}"/>`)
  // Bandkanten und Fermi-Niveau
  out.push(`<path d="${edge(wc[0], wc[1])}" fill="none" stroke="${t.text}" stroke-width="3"/>`)
  out.push(`<path d="${edge(wc[0] + gap, wc[1] + gap)}" fill="none" stroke="${t.text}" stroke-width="3"/>`)
  out.push(`<line x1="${box.x}" x2="${right}" y1="${fermi}" y2="${fermi}" stroke="${t.fermi}" stroke-width="2.5" stroke-dasharray="10 8"/>`)
  // Elektronen (Punkte) über der Leitungsbandkante, Löcher (Ringe) unter der Valenzbandkante:
  // viele, wo sie Majorität sind, wenige gegenüber.
  const electron = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="${t.n[1]}"/>`
  const hole = (x, y) => `<circle cx="${x}" cy="${y}" r="7" fill="none" stroke="${t.p[1]}" stroke-width="3"/>`
  const n = right - xr
  const p = xl - box.x
  for (const [f, d] of [[0.12, 13], [0.3, 28], [0.48, 14], [0.66, 27], [0.84, 13]]) out.push(electron(xr + f * n, wc[1] - d))
  for (const [f, d] of [[0.62, 16]]) out.push(electron(box.x + f * p, wc[0] - d))
  for (const [f, d] of [[0.16, 13], [0.34, 28], [0.52, 14], [0.7, 27], [0.88, 13]]) out.push(hole(box.x + f * p, wc[0] + gap + d))
  for (const [f, d] of [[0.38, 16]]) out.push(hole(xr + f * n, wc[1] + gap + d))
  // Beschriftung: die Bandkanten rechts, das Fermi-Niveau links, die Gebiete unten
  const label = (y, sub) =>
    `<text x="${right + 12}" y="${y + 8}" font-size="24" font-style="italic" font-weight="500" fill="${t.muted}">W<tspan font-size="16" dy="5" font-style="normal">${sub}</tspan></text>`
  out.push(label(wc[1], 'C'))
  out.push(
    `<text x="${box.x + 14}" y="${fermi - 12}" font-size="24" font-style="italic" font-weight="500" fill="${t.muted}">W<tspan font-size="16" dy="5" font-style="normal">F</tspan></text>`,
  )
  out.push(label(wc[1] + gap, 'V'))
  const region = (x, value) => `<text x="${x}" y="${box.y + box.h - 6}" font-size="22" font-weight="500" fill="${t.text}" text-anchor="middle">${value}</text>`
  out.push(region(box.x + p / 2, 'p'))
  out.push(region((xl + xr) / 2, 'RLZ'))
  out.push(region(xr + n / 2, 'n'))
  return out.join('\n  ')
}

// Wohin was kommt: das Vorschaubild mit 1280×640, das Banner mit 1280×400.
const layouts = {
  card: { glyph: [104, 77, 112], name: [232, 157, 60], art: { x: 668, y: 117, w: 500, h: 406 } },
  banner: { glyph: [56, 56, 96], name: [168, 124, 52], art: { x: 704, y: 56, w: 508, h: 296 } },
}

// lines: [y, Größe, Stärke, 'text' | 'muted', Text]
function card({ size: [width, height], theme, layout, lines }) {
  const t = themes[theme]
  const l = layouts[layout]
  const banner = layout === 'banner'
  const text = lines
    .map(
      ([y, size, weight, colour, value]) =>
        `<text x="${l.glyph[0] + 8}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${t[colour]}">${value}</text>`,
    )
    .join('\n  ')
  // Ein Banner ist eine Karte für sich: runde Ecken, der Rand des Themas.
  const ground = banner
    ? `<clipPath id="card"><rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="24"/></clipPath>
  <g clip-path="url(#card)"><rect width="${width}" height="${height}" fill="${t.ground}"/><rect width="${width}" height="8" fill="#DC2626"/></g>
  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="24" fill="none" stroke="${t.border}" stroke-width="2"/>`
    : `<rect width="${width}" height="${height}" fill="${t.ground}"/>
  <rect width="${width}" height="8" fill="#DC2626"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">
  <defs>
    <style>
      @font-face { font-family: Geist; src: url("${font}") format("woff2"); font-weight: 100 900; }
      text { font-family: Geist, sans-serif; letter-spacing: -0.01em; }
    </style>
  </defs>
  ${ground}
  ${glyph(t, ...l.glyph)}
  <text x="${l.name[0]}" y="${l.name[1]}" font-size="${l.name[2]}" font-weight="600" fill="${t.text}">Bandkante</text>
  ${text}
  ${bands(t, l.art)}
</svg>
`
}

const bannerLines = [
  [222, 34, 600, 'text', 'Halbleiter interaktiv simuliert,'],
  [266, 34, 600, 'text', 'vom Kristall bis zum MOSFET'],
  [328, 22, 500, 'muted', 'Läuft im Browser, auch offline, auf Deutsch und Englisch'],
]
// Doppelte Größe: scharf auf Bildschirmen mit hoher Dichte.
const double = (svg) => svg.replace('width="1280" height="400"', 'width="2560" height="800"')

// [SVG, Größe, PNG]
const cards = {
  'social-preview': [
    card({
      size: [1280, 640],
      theme: 'dark',
      layout: 'card',
      lines: [
        [355, 46, 600, 'text', 'Halbleiter interaktiv,'],
        [413, 46, 600, 'text', 'vom Kristall'],
        [471, 46, 600, 'text', 'bis zum MOSFET'],
        [545, 26, 500, 'muted', 'github.com/ohmtools/bandkante'],
      ],
    }),
    '1280x640',
  ],
  'banner-dark': [double(card({ size: [1280, 400], theme: 'dark', layout: 'banner', lines: bannerLines })), '2560x800'],
  'banner-light': [double(card({ size: [1280, 400], theme: 'light', layout: 'banner', lines: bannerLines })), '2560x800'],
}

for (const [name, [svg, size]] of Object.entries(cards)) {
  const source = path.join(here, `${name}.svg`)
  fs.writeFileSync(source, svg)
  execFileSync('web-shot', ['-t', '-s', size, source, path.join(here, `${name}.png`)], { stdio: 'inherit' })
}
