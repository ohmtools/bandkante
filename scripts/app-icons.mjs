// Grounds and sizes: specs/icons.md in github.com/ohmtools/design.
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
const whiteWithOpacityFromLightness =
  '<feColorMatrix type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0.4 0.7 0.3 0 0.12" result="light"/>'
const monochrome = logo
  .replace(/\s*<g id="shadow"[\s\S]*?<\/g>/, '')
  .replace(
    '</defs>',
    `<filter id="monochrome" filterUnits="userSpaceOnUse" x="-64" y="-64" width="640" height="640" color-interpolation-filters="sRGB">${whiteWithOpacityFromLightness}<feComposite in="light" in2="SourceGraphic" operator="in"/></filter></defs>`,
  )
  .replace('<g transform="', '<g filter="url(#monochrome)" transform="')
if (apple === logo || /id="shadow"/.test(monochrome) || !/filter="url\(#monochrome\)"/.test(monochrome)) {
  throw new Error('app-icons: public/logo.svg has another shape, adjust the replacements')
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
