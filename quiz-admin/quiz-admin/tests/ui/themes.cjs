// Run with node --test tests/ui/themes.cjs against the isolated local production build.
// Uses the browser runner's Playwright and Chromium, outside application dependencies.
const test = require('node:test')
const assert = require('node:assert/strict')
const { chromium } = require('playwright')

const origin = 'http://127.0.0.1:3045'
test('theme preference, first paint, keyboard navigation and responsive layout', async t => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || '/usr/bin/chromium' })
  t.after(() => browser.close())
  for (const width of [360, 820, 1440]) {
    await t.test(width + 'px', async () => {
      const page = await browser.newPage({ viewport: { width, height: 850 }, colorScheme: 'dark', reducedMotion: 'reduce' })
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort())
      await page.addInitScript(() => {
        new MutationObserver((_, observer) => {
          if (!document.body) return
          window.firstTheme = document.documentElement.dataset.theme
          observer.disconnect()
        }).observe(document, { subtree: true, childList: true })
      })
      const theme = () => page.locator('html').getAttribute('data-theme')
      await page.goto(origin + '/blogs')
      assert.equal(await theme(), 'dark')
      await page.getByRole('button', { name: 'Switch to light theme' }).press('Enter')
      await page.reload()
      assert.equal(await page.evaluate(() => window.firstTheme), 'light')
      assert.equal(await theme(), 'light')
      if (width < 1280) {
        const menu = page.getByRole('button', { name: 'Toggle navigation' })
        await menu.click()
        await page.locator('#mobile-nav').waitFor()
        await page.keyboard.press('Escape')
        await page.locator('#mobile-nav').waitFor({ state: 'detached' })
        assert.equal(await menu.getAttribute('aria-expanded'), 'false')
      }
      for (const path of ['/store', '/store/cart', '/quizzes', '/art-portraits', '/merchant/register']) {
        const response = await page.goto(origin + path)
        assert.equal(response.status(), 200)
        await page.locator('h1').first().waitFor()
        for (const expected of ['light', 'dark']) {
          assert.equal(await theme(), expected)
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), path)
          await page.locator('.theme-switch').click()
        }
      }
      await page.goto(origin + '/store?auth=signin')
      await page.getByRole('dialog').waitFor()
      await page.keyboard.press('Escape')
      await page.getByRole('dialog').waitFor({ state: 'detached' })
      await page.close()
    })
  }
})
