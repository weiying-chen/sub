import { expect, test } from '@playwright/test'

test('wheel scrolling at the Findings divider stays in the hovered pane', async ({ page }) => {
  // Long, untimed lines produce enough findings to overflow both scroll areas.
  const text = Array.from({ length: 80 }, (_, i) => (
    `Line ${i + 1}: This translation is deliberately longer than the maximum character limit.`
  )).join('\n')

  await page.addInitScript((value) => {
    localStorage.setItem('subs.editorText', value)
  }, text)
  await page.goto('/')
  await page.getByRole('button', { name: 'Plain text', exact: true }).click()

  const findings = page.locator('.findings-sidebar')
  const editor = page.locator('.app-editor-scroll')
  for (const pane of [findings, editor]) {
    await expect.poll(() => pane.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(0)
  }

  await findings.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await editor.evaluate((el) => { el.scrollTop = 0 })
  const bounds = await findings.boundingBox()
  if (!bounds) throw new Error('Findings pane is not visible')
  const y = bounds.y + bounds.height / 2
  await page.mouse.move(bounds.x + 2, y)
  await expect(page.locator('.findings-sidebar:hover')).toBeVisible()
  await page.mouse.wheel(0, 300)
  // Wheel scrolling is asynchronous; let the browser apply any chained scroll.
  await page.waitForTimeout(200)
  expect(await editor.evaluate((el) => el.scrollTop)).toBe(0)

  await page.mouse.move(bounds.x - 8, y)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => editor.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
})
