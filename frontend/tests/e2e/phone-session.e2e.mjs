// Ending a focus session locks the timer until the phone is paired again, from either device and for a
// remembered phone too. Runs a laptop page and a phone page in Chromium against a local DearIvy with its relay:
//
//   VITE_RELAY=http://localhost:8788/api/relay/ npm run build
//   npm run dev:api            (in another terminal)
//   npm run test:e2e           (DEARIVY_URL picks another address)
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { chromium, devices } from 'playwright'

const BASE = process.env.DEARIVY_URL ?? 'http://localhost:8788/'
let browser

before(async () => { browser = await chromium.launch() })
after(async () => { await browser?.close() })

/** A laptop page and a phone paired to it by the laptop's current code. */
async function pairUp({ phonePage = false, prefs = null } = {}) {
  const laptopCtx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  if (prefs) await laptopCtx.addInitScript((p) => localStorage.setItem('dearivy.prefs.v1', JSON.stringify(p)), prefs)
  const laptop = await laptopCtx.newPage()
  const channels = []
  laptop.on('request', (r) => { const m = /relay\/(dearivy-[0-9a-f]{24})\/sse/.exec(r.url()); if (m) channels.push(m[1]) })
  await laptop.goto(BASE + (phonePage ? '?nosplash&page=phone' : '?nosplash'))
  await laptop.getByText(/Pair your phone to begin|Point your phone/).first().waitFor()
  await laptop.waitForTimeout(500)
  const phoneCtx = await browser.newContext({ ...devices['iPhone 13 landscape'] })
  const phone = await phoneCtx.newPage()
  const code = ['DEARIVY3', 'focus', 0, 1500, channels.at(-1), Date.now() + 100_000, 'Focus 1 of 4'].join('|')
  await phone.goto(BASE + '?phone&nosplash&pair=' + encodeURIComponent(code))
  return { laptop, phone, phoneCtx }
}

/** Hides or shows the phone's page, as switching to another app and back does. */
const hidePhone = (phone, h) => phone.evaluate((h) => {
  Object.defineProperty(document, 'visibilityState', { value: h ? 'hidden' : 'visible', configurable: true })
  Object.defineProperty(document, 'hidden', { value: h, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}, h)

/** The phone leaves its timer during focus, so both devices show the reset notice. */
async function resetFromPhone(laptop, phone) {
  await laptop.getByRole('button', { name: 'Start focus' }).click()
  const hide = (h) => hidePhone(phone, h)
  await laptop.waitForTimeout(1500)
  await hide(true)
  await laptop.getByText('Focus interval reset').waitFor({ timeout: 15_000 })
  await hide(false)
  await phone.getByRole('button', { name: 'End session' }).waitFor({ timeout: 10_000 })
}

/** The laptop is back on the pairing screen with no timer to start, and the phone on its scan screen. */
async function assertLocked(laptop, phone) {
  await laptop.getByText('Pair your phone to begin').waitFor({ timeout: 10_000 })
  assert.equal(await laptop.getByRole('button', { name: 'Start focus' }).count(), 0, 'the timer can still be started')
  await phone.getByText('Scan to focus').waitFor({ timeout: 10_000 })
}

test('End session on the laptop unpairs the phone and locks the timer', async () => {
  const { laptop, phone } = await pairUp()
  await laptop.getByRole('button', { name: 'Start focus' }).waitFor()
  await resetFromPhone(laptop, phone)
  await laptop.getByRole('button', { name: 'End session' }).click()
  await assertLocked(laptop, phone)
  await phone.getByText('You ended the session on your laptop.').waitFor()
})

test('End session on the phone unpairs it and locks the timer', async () => {
  const { laptop, phone } = await pairUp()
  await laptop.getByRole('button', { name: 'Start focus' }).waitFor()
  await resetFromPhone(laptop, phone)
  await phone.getByRole('button', { name: 'End session' }).click()
  await assertLocked(laptop, phone)
})

test('a remembered phone stays unpaired after End session until Reconnect', async () => {
  const { laptop, phone } = await pairUp({ phonePage: true })
  await laptop.getByRole('button', { name: 'Remember this phone' }).click()
  await laptop.getByText(/paired now/).waitFor({ timeout: 10_000 })
  await laptop.getByRole('button', { name: 'Close' }).click()
  await laptop.getByRole('button', { name: 'Start focus' }).waitFor()
  await resetFromPhone(laptop, phone)
  await laptop.getByRole('button', { name: 'End session' }).click()
  await assertLocked(laptop, phone)
  // It doesn't reconnect by itself, so the timer stays locked.
  await laptop.waitForTimeout(6000)
  assert.equal(await laptop.getByRole('button', { name: 'Start focus' }).count(), 0, 'the remembered phone reconnected by itself')
  // Reconnect on the phone pairs it again without a new scan.
  await phone.getByRole('button', { name: 'Reconnect to my laptop' }).click()
  await laptop.getByRole('button', { name: 'Start focus' }).waitFor({ timeout: 15_000 })
  // and it stays paired: the knock that brought it back doesn't count as the phone reloading.
  await laptop.waitForTimeout(6000)
  assert.equal(await laptop.getByText('Pair your phone to begin').count(), 0, 'the reconnected phone was unpaired again')
  assert.equal(await phone.getByText('Scan to focus').count(), 0)
})

test('a laptop that lets a remembered phone go tells it, and the two pair up again', async () => {
  const { laptop, phone } = await pairUp({ phonePage: true })
  await laptop.getByRole('button', { name: 'Remember this phone' }).click()
  await laptop.getByText(/paired now/).waitFor({ timeout: 10_000 })
  const gate = phone.getByRole('button', { name: /Tap to start/ })
  if (await gate.count()) await gate.click()
  await phone.getByRole('button', { name: 'Pair again' }).click()
  await phone.getByRole('button', { name: 'Reconnect to my laptop' }).click()
  await laptop.getByText(/paired now/).waitFor({ timeout: 15_000 })
  // A knock from the paired phone well after pairing reads as the phone page reloading, so the laptop unpairs it.
  await laptop.waitForTimeout(7000)
  const key = await phone.evaluate(() => JSON.parse(localStorage.getItem('dearivy.remembered.laptops'))[0].key)
  await laptop.evaluate(([url, key]) => fetch(`${url}api/relay/dearivy-home-${key}`, { method: 'POST', body: 'K' }), [BASE, key])
  await laptop.getByText(/Point your phone/).waitFor({ timeout: 10_000 })
  // The phone hears about it and knocks again, so both end up paired on the same new code.
  await laptop.getByText(/paired now/).waitFor({ timeout: 20_000 })
  await laptop.waitForTimeout(3000)
  assert.equal(await laptop.getByText(/paired now/).count(), 1)
  assert.equal(await phone.getByText('Scan to focus').count(), 0, 'the phone is not on its timer')
})

test('with the Focus guard off, leaving the phone’s timer during focus resets nothing', async () => {
  // With the guard off nothing asks for a phone, so it is paired from the Phone page.
  const { laptop, phone } = await pairUp({ phonePage: true, prefs: { guardOn: false } })
  await laptop.getByText('Phone paired').waitFor({ timeout: 15_000 })
  await laptop.getByRole('button', { name: 'Close' }).click()
  await laptop.getByRole('button', { name: 'Start focus' }).click()
  await phone.getByText(/Focus guard is off/).waitFor({ timeout: 10_000 })
  await hidePhone(phone, true)
  phone.evaluate(() => window.dispatchEvent(new Event('blur')))
  // Well past the phone's 2 s grace period and the laptop's 4 s wait.
  await laptop.waitForTimeout(8000)
  await hidePhone(phone, false)
  await laptop.waitForTimeout(1500)
  assert.equal(await laptop.getByText('Focus interval reset').count(), 0, 'the laptop reset the interval')
  assert.equal(await phone.getByRole('button', { name: 'End session' }).count(), 0, 'the phone reset the interval')
  assert.equal(await laptop.getByText('Pair your phone to begin').count(), 0, 'the phone was unpaired')
  await laptop.getByRole('button', { name: /Pause/ }).first().waitFor()
})

test('with the Focus guard off, focus starts without pairing a phone', async () => {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } })
  await ctx.addInitScript(() => localStorage.setItem('dearivy.prefs.v1', JSON.stringify({ guardOn: false })))
  const laptop = await ctx.newPage()
  await laptop.goto(BASE + '?nosplash')
  await laptop.getByRole('button', { name: 'Start focus' }).click({ timeout: 15_000 })
  await laptop.getByRole('button', { name: /Pause/ }).first().waitFor()
  await laptop.waitForTimeout(3000)
  assert.equal(await laptop.getByText('Pair your phone to begin').count(), 0, 'the laptop asked for a phone')
  await laptop.getByRole('button', { name: /Pause/ }).first().waitFor({ timeout: 1000 })
})
