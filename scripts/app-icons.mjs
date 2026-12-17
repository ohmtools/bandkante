// Die App-Symbole, gerendert aus `public/logo.svg` (das Zeichen ohne Hintergrund) und
// `public/favicon.svg` mit sharp. Von Hand nach einer Änderung am Logo ausführen und die PNGs
// committen: `npm run icons`. Hintergründe und Größen nach dem OhmTools-Design
// (specs/icons.md): ein Zeichen, auf jeder Plattform deren eigener Grund.
//
// - `apple-touch-icon.png` (180): iOS nimmt das Symbol für den Home-Bildschirm nur von diesem
//   Link, nie aus dem Manifest, und ein Bild für hell und dunkel. Das Zeichen auf dem Verlauf
//   der dunklen Apple-Symbole, randlos: iOS rundet die Ecken selbst und malt Transparenz schwarz.
// - `icon-maskable-512.png`: Android schneidet App-Symbole auf seine eigene Form zu; ohne
//   maskable verkleinert es das Symbol auf eine weiße Platte. Das Zeichen auf der dunklen
//   Material-Fläche, randlos; es liegt im Kreis mit 40 % Radius, es wird also nichts abgeschnitten.
// - `icon-monochrome-512.png`: das Zeichen in einer Farbe mit seiner Deckkraft, für Androids
//   eingefärbte Symbole (in der Farbe des Hintergrundbilds): weiße Tinte deckend, die Farben
//   nach ihrer Helligkeit, ohne Schatten.
// - `icon-192.png`, `icon-512.png`: die `any`-Symbole des Manifests, die Windows und
//   Desktop-Browser auf ihren eigenen Grund setzen. Das Favicon: das Zeichen ohne Hintergrund
//   mit schwarzem Saum.
import fs from 'node:fs'
import path from 'node:path'
import sharp from 'sharp'

const root = path.resolve(import.meta.dirname, '..')
const logo = fs.readFileSync(path.join(root, 'public/logo.svg'), 'utf8')
const favicon = fs.readFileSync(path.join(root, 'public/favicon.svg'), 'utf8')

const onBackdrop = (fill, defs = '') =>
  logo.replace('</defs>', `${defs}</defs>\n  <rect width="512" height="512" fill="${fill}"/>`)

const apple = onBackdrop(
  'url(#backdrop)',
  '<linearGradient id="backdrop" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#313131"/><stop offset="1" stop-color="#141414"/></linearGradient>',
)
const android = onBackdrop('#1F1F1F')
// Überall weiß, die Deckkraft aus der Helligkeit der Farbe (mal ihrer eigenen).
const monochrome = logo
  .replace(/\s*<g id="shadow"[\s\S]*?<\/g>/, '')
  .replace(
    '</defs>',
    '<filter id="monochrome" filterUnits="userSpaceOnUse" x="-64" y="-64" width="640" height="640" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.4 0.7 0.3 0 0.12" result="light"/><feComposite in="light" in2="SourceGraphic" operator="in"/></filter></defs>',
  )
  .replace('<g transform="', '<g filter="url(#monochrome)" transform="')
if (apple === logo || /id="shadow"/.test(monochrome) || !/filter="url\(#monochrome\)"/.test(monochrome)) {
  throw new Error('app-icons: public/logo.svg hat eine andere Form, Ersetzungen anpassen')
}

const icons = [
  { file: 'apple-touch-icon.png', size: 180, svg: apple },
  { file: 'icon-maskable-512.png', size: 512, svg: android },
  { file: 'icon-monochrome-512.png', size: 512, svg: monochrome },
  { file: 'icon-192.png', size: 192, svg: favicon },
  { file: 'icon-512.png', size: 512, svg: favicon },
]

for (const { file, size, svg } of icons) {
  await sharp(Buffer.from(svg), { density: (72 * size) / 512 })
    .resize(size, size)
    .png({ compressionLevel: 9 })
    .toFile(path.join(root, 'public', file))
  console.log(`public/${file}`)
}
