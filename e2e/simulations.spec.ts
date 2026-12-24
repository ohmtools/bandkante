import { changesFrom, drawn, expect, picture, returnsTo, test } from './app.ts'

// Then nothing moves by itself, and the picture belongs to the settings alone.
test.use({ contextOptions: { reducedMotion: 'reduce' } })

const SIMULATIONS = [
  { tab: 'Halbleiter', onPhone: 'Kristall', effect: 'Störstellenerschöpfung', source: 'Spannung', current: 'Stromdichte', lens: 'Dichten', typed: ['2', '2,00 V'] },
  { tab: 'pn-Übergang', onPhone: 'pn', effect: 'Gleichgewicht', source: 'Spannung', current: 'Stromdichte', lens: 'Feld und Ladung', typed: ['450m', '450 mV'] },
  { tab: 'Bipolartransistor', onPhone: 'Bipolar', effect: 'Aktiv-normal', source: 'Basis–Emitter', current: 'Kollektorstromdichte', lens: 'Ströme', typed: ['0,6', '600 mV'] },
  { tab: 'MOSFET', onPhone: 'MOSFET', effect: 'Sättigung', source: 'Gate', current: 'Drainstrom je µm Weite', lens: 'Längs des Kanals', typed: ['1,5', '1,50 V'] },
]

for (const { tab, onPhone, effect, source, current, lens, typed } of SIMULATIONS)
  test(`${tab}: slider, keys and field change values and picture, the lens can be switched`, async ({ app }) => {
    await app.open()
    await app.simulation(app.phone ? onPhone : tab)
    await app.effect(effect)
    await drawn(app.lens)

    const value = app.value(source)
    const slider = app.slider(source)
    let [shown, flowing, lensPicture] = [await value.innerText(), await app.computed(current).innerText(), await picture(app.lens)]
    const reacts = async () => {
      await expect(value).not.toHaveText(shown)
      await expect(app.computed(current)).not.toHaveText(flowing)
      await changesFrom(app.lens, lensPicture)
      ;[shown, flowing, lensPicture] = [await value.innerText(), await app.computed(current).innerText(), await picture(app.lens)]
    }

    const track = (await slider.boundingBox())!
    const at = { x: track.width * 0.7, y: track.height / 2 }
    if (app.phone) await slider.tap({ position: at })
    else {
      await slider.hover({ position: { ...at, x: track.width / 2 } })
      await app.page.mouse.down()
      await slider.hover({ position: at })
      await app.page.mouse.up()
    }
    await reacts()

    await slider.press('PageDown')
    await reacts()

    await app.type(source, typed[0])
    await expect(value).toHaveText(typed[1])
    await reacts()

    await app.pickLens(lens)
    await changesFrom(app.lens, lensPicture)
  })

test('what does not fit the range is not taken, and Esc brings the value back', async ({ app, page }) => {
  await app.open()
  await app.press(app.value('Spannung'))
  const field = page.getByRole('textbox', { name: 'Spannung', exact: true })
  await field.fill('0,3')
  await expect(app.computed('Stromdichte')).not.toHaveText('0 A/cm²')
  await field.fill('300')
  await expect(page.getByText('Außerhalb des Bereichs, nicht übernommen.')).toBeVisible()
  await field.press('Escape')
  await expect(app.value('Spannung')).toHaveText('0 V')
  await expect(app.computed('Stromdichte')).toHaveText('0 A/cm²')
})

test('keys there and back return to a typed value, also after a key that had nowhere left to go', async ({ app }) => {
  await app.open()
  await app.setup(async () => {
    const [slider, value] = [app.slider('Licht'), app.value('Licht')]
    await slider.press('End')
    await expect(value).toHaveText('100 %')
    await slider.press('ArrowRight')
    // Shown rounded, like the step after it; the one before is 33 %.
    await app.type('Licht', '33,5')
    await expect(value).toHaveText('34 %')
    await slider.press('ArrowRight')
    await expect(slider).toHaveAttribute('aria-valuetext', '34 %')
    await slider.press('ArrowLeft')
    await expect(value).toHaveText('34 %')
    await slider.press('ArrowLeft')
    await expect(value).toHaveText('33 %')
  })
})

test('a mark moves the slider to where an effect begins', async ({ app }) => {
  await app.open()
  await app.press(app.button('Beginn der idealen Steigung: Regler dorthin setzen'))
  await app.effect('Ideale Diode')
})

test('the setup of the device: material, doping and an edge pulled by key', async ({ app }) => {
  await app.open()
  const before = await picture(app.device)
  await app.setup(async () => {
    await app.pick(/Material wählen$/, 'GaAs')
    await expect(app.button(/^GaAs Material/)).toBeVisible()
    await app.type('n-Gebiet', '1e17')
    await expect(app.value('n-Gebiet')).toHaveText('10¹⁷ cm⁻³')
  })
  await changesFrom(app.device, before)
  await expect(app.value('Weite des n-Gebiets')).toHaveText('300 µm')
  await app.slider('Weite des n-Gebiets ziehen').press('PageDown')
  await expect(app.value('Weite des n-Gebiets')).not.toHaveText('300 µm')
})

test('the read head says what holds at a place, until it is taken away', async ({ app, page }) => {
  await app.open()
  const before = await picture(app.lens)
  const at = { x: 110, y: 120 }
  const surface = page.getByRole('group', { name: /^Tippen oder Ziehen im Bauelement/ })
  await (app.phone ? surface.tap({ position: at }) : surface.click({ position: at }))
  if (!app.phone) await page.mouse.move(0, 0)
  await expect(page.getByText(/^n = .* · p = .* · E = /)).toBeVisible()
  await changesFrom(app.lens, before)
  await app.press(app.button('Lesekopf entfernen'))
  if (!app.phone) await page.mouse.move(0, 0)
  await returnsTo(app.lens, before)
})

test('a value opens its formula with the numbers put in, which follow the slider', async ({ app, page }) => {
  await app.open()
  await app.press(app.computed('Stromdichte'))
  const formula = page.getByRole('dialog', { name: 'Formel zu Stromdichte' })
  await expect(formula.getByText('Ergebnis')).toBeVisible()
  await expect(formula).toContainText('0 A/cm²')
  await page.keyboard.press('Escape')
  await expect(formula).toBeHidden()
  await app.type('Spannung', '0,45')
  await expect(app.computed('Stromdichte')).not.toHaveText('0 A/cm²')
  const result = await app.computed('Stromdichte').innerText()
  await app.press(app.computed('Stromdichte'))
  await expect(formula).toContainText(result)
})
