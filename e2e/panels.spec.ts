import { changesFrom, expect, picture, test } from './app.ts'

test.use({ contextOptions: { reducedMotion: 'reduce' } })

test('the measurement follows the device, switches its chart and scale and closes', async ({ app }) => {
  await app.open('#sim=junction&U=0.45')
  const measurement = app.phone ? await app.openPanel('Messung') : app.panel('Messung')
  await expect(measurement.getByRole('img', { name: /^Kennlinie\. U = 450 mV/ })).toBeVisible()
  await expect(measurement.getByText('Ideale Diode')).toBeVisible()

  const curve = measurement.getByRole('img', { name: /^Kennlinie/ }).locator('path').last()
  const logarithmic = await curve.getAttribute('d')
  await app.press(measurement.getByRole('tab', { name: 'linear' }))
  await expect(curve).not.toHaveAttribute('d', logarithmic!)

  await app.pick(/^Diagramm wählen/, 'Kapazitäten über U')
  const capacitances = measurement.getByRole('img', { name: /^Kapazitäten über U/ })
  await expect(capacitances).toBeVisible()
  const before = await capacitances.getAttribute('aria-label')

  await app.closePanel('Messung')
  await app.type('Spannung', '-3')
  await app.openPanel('Messung')
  await expect(capacitances).not.toHaveAttribute('aria-label', before!)
})

test('the map shows where the device is, moves it and closes', async ({ app }) => {
  await app.open()
  const map = await app.openPanel('Landkarte der Effekte')
  const cells = map.getByRole('img', { name: /^Landkarte über / })
  await expect.poll(() => picture(cells), { message: 'the map is computed' }).not.toBe(0)
  await expect(map.getByText('Du bist hier')).toBeVisible()

  const point = map.getByRole('slider', { name: 'Zustand auf der Landkarte' })
  const place = await point.getAttribute('aria-valuetext')
  for (let i = 0; i < 8; i++) await point.press('ArrowRight')
  await expect(point).not.toHaveAttribute('aria-valuetext', place!)
  await expect(map.getByText('Ideale Diode')).toBeVisible()

  const before = await picture(cells)
  await app.pick('Achsen', 'NA über U')
  await changesFrom(cells, before)

  await app.closePanel('Landkarte der Effekte')
  await app.effect('Ideale Diode')
  await expect(app.value('Spannung')).not.toHaveText('0 V')
})

test('the guide sets the device for each step and closes', async ({ app, page }) => {
  await app.open()
  await app.press(app.button('Anleitung'))
  const heading = page.getByRole('heading', { level: 3 })
  await expect(heading).toHaveText('Gedankenexperiment: p und n zusammenbringen')
  await expect(app.button('Zurück')).toBeDisabled()

  const steps = [
    { title: 'Gleichgewicht von Diffusion und Drift', lens: 'Bänder', effect: 'Gleichgewicht' },
    { title: 'Kurzes Bahngebiet', lens: 'Dichten', effect: 'Ideale Diode' },
    { title: 'Asymmetrischer Übergang', lens: 'Feld und Ladung', effect: 'Gleichgewicht' },
  ]
  for (const { title, lens, effect } of steps) {
    await app.press(app.button('Weiter'))
    await expect(heading).toContainText(title)
    await expect(page.getByRole('img', { name: `Linse: ${lens}`, exact: true })).toBeVisible()
    await app.effect(effect)
  }
  await app.press(app.button('Zurück'))
  await expect(heading).toContainText('Kurzes Bahngebiet')
  await expect(app.value('Spannung')).toHaveText('300 mV')

  // The step stays while the guide is closed.
  await app.press(app.button('Anleitung'))
  await expect(heading).toHaveCount(0)
  await app.press(app.button('Anleitung'))
  await expect(heading).toContainText('Kurzes Bahngebiet')
})
