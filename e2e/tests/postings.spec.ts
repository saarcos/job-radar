import { setTimeout } from 'node:timers/promises'

import { expect, openTab, posting, test } from '../fixtures.ts'

test('a posting that is opened goes from New to Seen', async ({ page }) => {
  await page.goto('/')
  await expect(posting(page, 0)).toContainText('New')

  // Storing it takes longer than going to Seen, whose list then arrives without it.
  await page.route('/api/jobs/*', async (route) => {
    if (route.request().method() === 'PATCH') await setTimeout(300)
    await route.continue()
  })
  await posting(page, 0).click()
  // It is seen once it has loaded: leaving sooner is not opening it.
  await expect(posting(page, 0)).not.toContainText('New')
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
