import { changesFrom, expect, picture, test } from './app.ts'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('the language is switched and kept', async ({ app, page }) => {
  await app.open()
  const general = await app.settings('Allgemein')
  await app.press(general.getByRole('tab', { name: 'English' }))
  await expect(page.getByRole('button', { name: 'Presets' })).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.reload()
  await expect(page.getByRole('img', { name: 'Effect: Equilibrium' })).toBeVisible()
})

test('page and pictures follow the colour scheme of the device', async ({ app, page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await app.open()
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const [light, device, lens] = [await background(), await picture(app.device), await picture(app.lens)]
  await page.emulateMedia({ colorScheme: 'dark' })
  await expect.poll(background).not.toBe(light)
  await changesFrom(app.device, device)
  await changesFrom(app.lens, lens)
})

test('a changed constant counts everywhere, is announced and can be taken back', async ({ app, page }) => {
  await app.open()
  const barrier = async () => {
    if (!app.phone) return app.computed('Diffusionsspannung').innerText()
    await app.openPanel('Messung')
    const text = await app.computed('Diffusionsspannung').innerText()
    await app.closePanel('Messung')
    return text
  }
  const hint = app.button('Konstanten geändert')
  const before = await barrier()
  await expect(hint).toHaveCount(0)

  let constants = await app.settings('Konstanten')
  await app.press(constants.getByRole('button', { name: /^Material/ }))
  const gap = constants.getByRole('textbox', { name: /^Bandlücke/ })
  const standard = await gap.inputValue()
  await gap.fill('viel')
  await expect(constants.getByText(/^Keine lesbare Zahl/)).toBeVisible()
  await gap.fill('1,15')
  await expect(constants.getByText(/^Keine lesbare Zahl/)).toHaveCount(0)
  await app.closeSettings()
  await expect(hint).toBeVisible()
  expect(await barrier()).not.toBe(before)

  await app.press(hint)
  constants = app.phone ? app.panel('Konstanten') : page.getByRole('dialog', { name: 'Einstellungen' })
  await expect(gap).toHaveValue('1,15')
  await app.press(constants.getByRole('button', { name: 'Alle zurücksetzen' }))
  await app.press(page.getByRole(app.phone ? 'dialog' : 'alertdialog').last().getByRole('button', { name: 'Alle zurücksetzen' }))
  await expect(gap).toHaveValue(standard)
  await app.closeSettings()
  await expect(hint).toHaveCount(0)
  expect(await barrier()).toBe(before)
})
