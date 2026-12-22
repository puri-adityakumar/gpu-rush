import { test, expect } from '@playwright/test'
import { randomBytes } from 'node:crypto'

const credentials = () => ({
  name: `racer_${randomBytes(4).toString('hex')}`,
  password: randomBytes(12).toString('hex'),
})
const button = (page, name) => page.getByRole('button', { name, exact: typeof name === 'string' }).first()
const click = (page, name) => button(page, name).click()
async function enter(page, { name, password }, signup = false) {
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Player name').fill(name)
  await dialog.locator('input[name=password]').fill(password)
  await click(dialog, signup ? 'Create account' : 'Log in')
}
async function start(page) {
  await page.goto('/')
  await click(page, 'Play now')
  await click(page, 'Start round')
  await expect(page.getByText('Trading floor')).toBeVisible()
}

test.describe.configure({ mode: 'parallel' })

test('real-time round: jobs, bot trades, expiry, ranked guest upgrade and replay', async ({ page }) => {
  test.setTimeout(122000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await start(page)
  const gameUrl = page.url()
  await click(page, /Buy Spark/)
  await click(page, 'Run contract')
  await expect(page.getByText('Completed Voice clone')).toBeVisible()
  await click(page, /Buy Spark/)
  await click(page, /Buy Vector/)
  await click(page, 'Run contract')
  await expect(page.getByText('Completed Model tuning')).toBeVisible()
  const type = (await page.locator('.offer button').textContent()).split(' ')[1]
  await click(page, new RegExp(`Buy ${type}`))
  await click(page, `Sell ${type} to Byte`)
  await expect(button(page, 'Sold to Byte')).toBeDisabled()
  await page.reload()
  await expect(page.getByText('Completed Voice clone')).toBeVisible()
  await expect(page.getByText('Market 2/6')).toBeVisible({ timeout: 17500 })
  await expect(page.locator('.results h1')).toBeVisible({ timeout: 80000 })
  await expect(page.getByText(/2 contracts · 1 bot trade ·/)).toBeVisible()
  const user = credentials()
  await click(page, 'Sign up to keep your runs')
  await enter(page, user, true)
  await page.getByRole('link', { name: 'Leaderboard', exact: true }).first().click()
  await expect(page.getByRole('cell', { name: user.name })).toBeVisible()
  await click(page, '7 days')
  await expect(page.getByRole('cell', { name: user.name })).toBeVisible()
  await page.getByRole('link', { name: 'My runs' }).click()
  await page.locator('.record').first().click()
  await expect(page).toHaveURL(gameUrl)
  await click(page, 'Play again')
  await click(page, 'Start round')
  await expect(page).not.toHaveURL(gameUrl)
  expect(errors).toEqual([])
})

test('login, duplicate prevention, password rotation, guest access, mute and rules', async ({ page }) => {
  const user = credentials()
  await page.goto('/')
  await click(page, 'Mute sound')
  await page.reload()
  await click(page, 'Enable sound')
  await page.getByRole('link', { name: 'Full rules' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await click(page, 'Got it')
  await click(page, 'Sign up')
  await enter(page, user, true)
  await page.getByRole('link', { name: 'My runs' }).click()
  await click(page, 'Change password')
  await page.locator('input[name=current]').fill(user.password)
  const fresh = credentials().password
  await page.locator('input[name=password]').fill(fresh)
  await click(page.getByRole('dialog'), 'Change password')
  await expect(page.getByText('Password updated')).toBeVisible()
  await click(page, 'Log out')
  await click(page, 'Sign up')
  await enter(page, user, true)
  await expect(page.getByRole('alert')).toContainText('taken')
  await click(page.getByRole('dialog'), 'Log in')
  await enter(page, user)
  await expect(page.getByRole('alert')).toContainText('Incorrect')
  await enter(page, { ...user, password: fresh })
  await expect(page.getByRole('link', { name: user.name })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('link', { name: user.name })).toBeVisible()
})

test('mobile guest play, active round recovery, selling and forfeiting', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await start(page)
  await click(page, /Buy Vector/)
  await click(page, /Sell Vector for/)
  await expect(page.getByText('Sold Vector')).toBeVisible()
  const url = page.url()
  await page.getByRole('link', { name: 'GPU Rush home' }).first().click()
  await click(page, 'Resume game')
  await expect(page).toHaveURL(url)
  await click(page, 'Rules')
  await page.keyboard.press('Escape')
  await click(page, 'Forfeit round')
  await click(page, 'Keep playing')
  await click(page, 'Forfeit round')
  await click(page, 'Forfeit')
  await expect(page.getByText('Round forfeited')).toBeVisible()
  await expect(page.getByText('Sold Vector')).toBeVisible()
})

test('no horizontal overflow on phones, tablets and wide screens', async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('.hero-title')).toBeVisible()
  for (const width of [320, 360, 390, 430, 768, 800, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 820 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `home at ${width}px`,
    ).toBeLessThanOrEqual(width)
  }
  await start(page)
  for (const width of [320, 360, 390, 430, 768, 800, 1024, 1280, 1920]) {
    await page.setViewportSize({ width, height: 820 })
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
      `game at ${width}px`,
    ).toBeLessThanOrEqual(width)
  }
})
