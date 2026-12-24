import { changesFrom, expect, picture, returnsTo, test } from './app.ts'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('a shared link opens exactly the same state', async ({ app, page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await app.open('#sim=bipolar')
  await app.type('Basis–Emitter', '0,7')
  await app.type('Kollektor–Emitter', '2,5')
  await app.pickLens('Dichten')
  await app.setup(() => app.press(app.button('Link kopieren')))
  await expect(page.getByText('Link kopiert')).toBeVisible()
  const link = await page.evaluate(() => navigator.clipboard.readText())

  // Someone else opens it: nothing is stored there.
  const other = await context.newPage()
  await other.addInitScript(() => localStorage.clear())
  await other.goto(link)
  await expect(other.getByRole('button', { name: 'Basis–Emitter: 700 mV, Wert eingeben' })).toBeVisible()
  await expect(other.getByRole('button', { name: 'Kollektor–Emitter: 2,50 V, Wert eingeben' })).toBeVisible()
  await expect(other.getByRole('img', { name: 'Linse: Dichten' })).toBeVisible()
  await returnsTo(other.getByRole('img', { name: 'Linse: Dichten' }), await picture(app.lens))
})

test('a preset sets the device, the reset takes it back', async ({ app }) => {
  await app.open()
  const [device, lens] = [await picture(app.device), await picture(app.lens)]
  await app.pick('Voreinstellungen', /^Z-Diode/)
  await app.effect('Zener-Effekt')
  await expect(app.value('Spannung')).toHaveText('−5,00 V')
  await changesFrom(app.lens, lens)
  await app.setup(() => app.press(app.button('Auf den Ausgangszustand zurücksetzen')))
  await app.effect('Gleichgewicht')
  await expect(app.value('Spannung')).toHaveText('0 V')
  await returnsTo(app.lens, lens)
  await returnsTo(app.device, device)
})

test('a shadow keeps the settings in the picture and gives them back', async ({ app, page }) => {
  await app.open()
  await app.type('Spannung', '0,45')
  await app.effect('Ideale Diode')
  await app.press(app.button('Schatten'))
  await app.setup(() => app.press(app.button('Auf den Ausgangszustand zurücksetzen')))
  await app.effect('Gleichgewicht')
  const withShadow = await picture(app.lens)

  await app.press(app.button('Schatten verwalten'))
  const list = page.getByRole('dialog', { name: 'Schatten verwalten' })
  await expect(list.getByText('450 mV')).toBeVisible()
  await app.press(list.getByRole('button', { name: 'Einstellungen anwenden' }))
  await expect(list.getByText('wie jetzt')).toBeVisible()
  await app.press(list.getByRole('button', { name: 'Schatten löschen' }))
  await expect(list.getByText(/^Noch kein Schatten/)).toBeVisible()
  await page.keyboard.press('Escape')
  await app.effect('Ideale Diode')
  await app.setup(() => app.press(app.button('Auf den Ausgangszustand zurücksetzen')))
  await app.effect('Gleichgewicht')
  await changesFrom(app.lens, withShadow)
})

test('a reload keeps simulation, settings, lens and shadows', async ({ app, page }) => {
  await app.open()
  await app.simulation('MOSFET')
  await app.type('Gate', '1,5')
  await app.pickLens('Längs des Kanals')
  await app.press(app.button('Schatten'))
  await app.simulation(app.phone ? 'pn' : 'pn-Übergang')
  await app.type('Spannung', '0,3')
  await expect(page).toHaveURL(/sim=junction.*U=0\.3/)

  await page.reload()
  await expect(app.value('Spannung')).toHaveText('300 mV')
  await app.simulation('MOSFET')
  await expect(app.value('Gate')).toHaveText('1,50 V')
  await expect(page.getByRole('img', { name: 'Linse: Längs des Kanals' })).toBeVisible()
  await app.press(app.button('Schatten verwalten'))
  await expect(page.getByRole('dialog', { name: 'Schatten verwalten' }).getByText('wie jetzt')).toBeVisible()
})

test.describe('installed', () => {
  test.use({ serviceWorkers: 'allow' })

  test('the app opens without a connection after the first visit', async ({ app, page, context }) => {
    await app.open()
    await page.evaluate(async () => void (await navigator.serviceWorker.ready))
    await context.setOffline(true)
    await page.reload()
    await app.effect('Gleichgewicht')
    await app.type('Spannung', '0,45')
    await app.effect('Ideale Diode')
  })
})
