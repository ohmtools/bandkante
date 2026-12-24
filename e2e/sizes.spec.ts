import { drawn, expect, test } from './app.ts'

// Those of CLAUDE.md. Each language brings the other colour scheme.
const PHONE = { hasTouch: true, isMobile: true }
const SIZES = [
  { width: 360, height: 740, ...PHONE },
  { width: 400, height: 860, ...PHONE },
  { width: 844, height: 390, ...PHONE },
  { width: 834, height: 1194, ...PHONE },
  { width: 1194, height: 834, ...PHONE },
  { width: 1440, height: 900 },
  { width: 1920, height: 1080 },
]
const LANGUAGES = [
  { locale: 'de-DE', colorScheme: 'light', simulations: 'Simulationen', device: /^Effekt: /, lens: /^Linse: / },
  { locale: 'en-US', colorScheme: 'dark', simulations: 'Simulations', device: /^Effect: /, lens: /^Lens: / },
] as const

for (const { width, height, ...device } of SIZES)
  for (const { locale, colorScheme, ...names } of LANGUAGES)
    test.describe(`${width} × ${height}, ${locale}`, () => {
      test.use({ viewport: { width, height }, ...device, locale, colorScheme, contextOptions: { reducedMotion: 'reduce' } })

      test('shows every simulation, and the page never scrolls', async ({ page }) => {
        await page.goto('/')
        const tabs = page.getByRole('tablist', { name: names.simulations }).getByRole('tab')
        await expect(tabs).toHaveCount(4)
        for (const tab of await tabs.all()) {
          await tab.click()
          await expect(tab).toHaveAttribute('aria-selected', 'true')
          await drawn(page.getByRole('img', { name: names.device }))
          await drawn(page.getByRole('img', { name: names.lens }))
          const beyond = await page.evaluate(() => {
            const { scrollWidth, scrollHeight } = document.documentElement
            return [scrollWidth - innerWidth, scrollHeight - innerHeight]
          })
          expect(beyond, 'width and height beyond the window').toEqual([0, 0])
        }
      })
    })
