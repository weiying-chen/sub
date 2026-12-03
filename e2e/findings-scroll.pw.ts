import { expect, test } from '@playwright/test'

for (const position of ['middle', 'bottom'] as const) {
  test(`clicking a ${position} finding scrolls its line into view`, async ({ page }) => {
    const target = 'This translation is deliberately longer than the maximum character limit.'
    const lines = Array.from({ length: 180 }, () => 'Short translation.')
    lines[position === 'middle' ? 90 : lines.length - 1] = target

    await page.addInitScript((text) => {
      localStorage.setItem('subs.editorText', text)
    }, lines.join('\n'))
    await page.goto('/')
    await page.getByRole('button', { name: 'Plain text', exact: true }).click()

    const editor = page.locator('.app-editor-scroll')
    const line = editor.locator('.cm-line').filter({ hasText: target })
    const finding = page.locator('.findings-sidebar').getByRole('button', {
      name: /Translation line has too many characters/,
    }).filter({ hasText: target })

    await expect(finding).toBeVisible()
    await expect(line).not.toBeInViewport()
    await finding.click()

    if (position === 'bottom') {
      await expect(line).toBeInViewport({ ratio: 1 })
      await expect.poll(() => editor.evaluate((el) =>
        Math.abs(el.scrollHeight - el.clientHeight - el.scrollTop)
      )).toBeLessThanOrEqual(1)
      return
    }

    await expect.poll(async () => {
      const [pane, row] = await Promise.all([editor.boundingBox(), line.boundingBox()])
      if (!pane || !row) return Infinity
      return Math.abs(row.y + row.height / 2 - (pane.y + pane.height / 2))
    }, { message: 'The clicked finding line should land within 16 px of the editor center' })
      .toBeLessThanOrEqual(16)
  })
}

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
  const hidden = 'rgba(0, 0, 0, 0) rgba(0, 0, 0, 0)'
  await expect(editor).toHaveCSS('scrollbar-width', 'thin')
  await expect(findings).toHaveCSS('scrollbar-width', 'thin')
  await expect(editor).toHaveCSS('scrollbar-gutter', 'auto')
  await page.mouse.move(bounds.x + 2, y)
  await expect(page.locator('.findings-sidebar:hover')).toBeVisible()
  await expect(editor).toHaveCSS('scrollbar-color', hidden)
  await expect(findings).not.toHaveCSS('scrollbar-color', hidden)
  await page.mouse.wheel(0, 300)
  // Wheel scrolling is asynchronous; let the browser apply any chained scroll.
  await page.waitForTimeout(200)
  expect(await editor.evaluate((el) => el.scrollTop)).toBe(0)

  await page.mouse.move(bounds.x - 8, y)
  await expect(editor).not.toHaveCSS('scrollbar-color', hidden)
  await expect(findings).toHaveCSS('scrollbar-color', hidden)
  await page.mouse.wheel(0, 300)
  await expect.poll(() => editor.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
})
