import { expect, openTab, posting, test } from '../fixtures.ts'

test('a posting that is opened goes from New to Seen', async ({ page }) => {
  await page.goto('/')
  await expect(posting(page, 0)).toContainText('New')

  // Asked for before the click, or it could arrive before anyone waits for it.
  const stored = page.waitForResponse((response) => response.request().method() === 'PATCH')
  await posting(page, 0).click()
  await expect(posting(page, 0)).not.toContainText('New')
  await stored

  await openTab(page, 'Seen')
  await expect(posting(page, 0)).toBeVisible()

  await openTab(page, 'New')
  // The list first: while it loads, no posting is in it.
  await expect(posting(page, 1)).toBeVisible()
  await expect(posting(page, 0)).toBeHidden()
})

test('a posting that is dismissed can be brought back', async ({ page }) => {
  await page.goto('/')
  await posting(page, 0).click()

  await page.getByRole('button', { name: 'Dismiss' }).click()
  // The list is there, with the others: it is not that it has not loaded.
  await expect(posting(page, 1)).toBeVisible()
  await expect(posting(page, 0)).toBeHidden()

  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(posting(page, 0)).toBeVisible()
})
