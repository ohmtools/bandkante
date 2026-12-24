import { changesFrom, expect, frames, picture, test, type App } from './app.ts'

// No first visit: that begins with the thought experiment in place of the device, whose last picture stands still.
test.beforeEach(({ page }) => page.addInitScript(() => localStorage.setItem('bandkante:intro', 'true')))

const UNITS: Record<string, number> = { ps: 1e-12, ns: 1e-9, µs: 1e-6, ms: 1e-3, s: 1 }

/** The real time of the running process, which the speed button tells on the desktop */
async function realTime(app: App): Promise<number | null> {
  const name = await app.button(/^Geschwindigkeit: /).getAttribute('aria-label')
  const [, number, unit] = name?.match(/, ([\d,]+) ([pnµm]?s)/) ?? []
  return unit ? Number(number.replace(',', '.')) * UNITS[unit] : null
}

async function slowMotion(app: App, ratio: string) {
  await app.press(app.button(/^Geschwindigkeit: /))
  await app.type('Zeitlupe', ratio)
  await app.page.keyboard.press('Escape')
  await expect(app.value('Zeitlupe')).toBeHidden()
  await expect(app.button(/^Geschwindigkeit: /)).toContainText(ratio)
}

/** What a running process changes on the screen */
const seen = (app: App): Record<string, () => Promise<unknown>> => ({
  current: () => app.computed('Stromdichte').innerText(),
  device: () => picture(app.device),
  lens: () => picture(app.lens),
  // The phone has no room for these two. The curve is drawn up to the time shown.
  ...(!app.phone && {
    time: () => realTime(app),
    curve: async () => (await app.page.getByRole('img', { name: 'Strom über der Zeit' }).locator('path').last().boundingBox())?.width,
  }),
})

async function look(app: App) {
  const values: Record<string, unknown> = {}
  for (const [what, read] of Object.entries(seen(app))) values[what] = await read()
  return values
}

/** Everything becomes different from `before` */
async function movesOn(app: App, before: Record<string, unknown>) {
  for (const [what, read] of Object.entries(seen(app))) await expect.poll(read, { message: what }).not.toBe(before[what])
}

/** Switches the diode on, in slow motion that outlasts the test */
async function startProcess(app: App) {
  await app.open()
  await slowMotion(app, '2M')
  await app.type('Spannung', '0,5')
  await expect(app.computed('Stromdichte')).not.toHaveText('0 A/cm²')
}

test('a process runs, stands still in the pause, goes on after it and comes to its end', async ({ app, page }) => {
  await startProcess(app)
  await movesOn(app, await look(app))

  await app.press(app.button('Pause'))
  await expect(app.button('Weiter')).toBeVisible()
  const paused = await look(app)
  await frames(page)
  expect(await look(app)).toEqual(paused)

  await app.press(app.button('Weiter'))
  await movesOn(app, paused)

  await slowMotion(app, '10k')
  if (!app.phone) await expect.poll(() => realTime(app)).toBeNull()
  await app.press(app.computed('Stromdichte'))
  const formula = page.getByRole('dialog', { name: 'Formel zu Stromdichte' })
  const result = await formula.getByText('Ergebnis').locator('xpath=following-sibling::*').innerText()
  await page.keyboard.press('Escape')
  await expect(app.computed('Stromdichte')).toHaveText(result)
})

test('the steps go forward and back to the same picture', async ({ app }) => {
  await startProcess(app)
  await app.press(app.button('Pause'))
  await expect(app.button('Weiter')).toBeVisible()
  const paused = await look(app)
  for (let i = 0; i < 3; i++) await app.press(app.button('Schritt vor'))
  await movesOn(app, paused)
  for (let i = 0; i < 3; i++) await app.press(app.button('Schritt zurück'))
  await expect.poll(() => look(app)).toEqual(paused)
})

test('space pauses, period and comma step', async ({ app }) => {
  test.skip(app.phone, 'no keyboard')
  await startProcess(app)
  const slider = app.slider('Spannung')
  await slider.press(' ')
  await expect(app.button('Weiter')).toBeVisible()
  const paused = await realTime(app)
  await slider.press('.')
  await expect.poll(() => realTime(app)).toBeGreaterThan(paused!)
  await slider.press(',')
  await expect.poll(() => realTime(app)).toBe(paused)
  await slider.press(' ')
  await expect(app.button('Pause')).toBeVisible()
})

test('a changed speed can be set back', async ({ app }) => {
  await app.open()
  await slowMotion(app, '2M')
  await app.press(app.button(/^Geschwindigkeit: /))
  await app.press(app.button('Auf Standard zurücksetzen'))
  await expect(app.value('Zeitlupe')).toHaveText('50k')
})

test('the particles move by themselves, but not for those who want less motion', async ({ app, page }) => {
  await app.open('#sim=crystal&U=2')
  await changesFrom(app.device, await picture(app.device))
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await frames(page, 5)
  const still = await picture(app.device)
  await frames(page)
  expect(await picture(app.device)).toBe(still)
})
