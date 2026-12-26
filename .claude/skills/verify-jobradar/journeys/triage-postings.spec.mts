import { expect, openTab, posting, test } from '../harness.mts'

test('triage-postings', async ({ page, proof }) => {
  await test.step('open: a new posting becomes seen', async () => {
    await page.goto('/')
    await expect(posting(page, 0)).toContainText('New')
    await proof.screen('list')
    await posting(page, 0).click()
    await expect(page.getByRole('article')).toContainText('Example 0')
    await expect(posting(page, 0)).not.toContainText('New')
    await proof.screen('open')
    expect((await proof.stored('seen', '/api/jobs/1')).status).toBe('seen')
  })

  await test.step('tabs: it is in Seen, and no longer in New', async () => {
    await openTab(page, 'Seen')
    await expect(posting(page, 0)).toBeVisible()
    await expect(posting(page, 1)).toBeHidden()
    await openTab(page, 'New')
    await expect(posting(page, 1)).toBeVisible()
    await expect(posting(page, 0)).toBeHidden()
    await openTab(page, 'All')
  })

  await test.step('dismiss and undo', async () => {
    await posting(page, 0).click()
    await page.getByRole('button', { name: 'Dismiss' }).click()
    // The next one opens by itself.
    await expect(page.getByRole('article')).toContainText('Example 1')
    await expect(posting(page, 0)).toBeHidden()
    await proof.screen('dismissed')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(posting(page, 0)).toBeVisible()
    await expect(page.getByRole('article')).toContainText('Example 0')
  })

  await test.step('dismiss and restore, after a reload', async () => {
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(posting(page, 0)).toBeHidden()
    await expect(async () => {
      expect((await proof.stored('dismissed', '/api/jobs/1')).status).toBe('dismissed')
    }).toPass({ timeout: 5000 })
    await page.reload()
    await openTab(page, 'Dismissed')
    await posting(page, 0).click()
    await page.getByRole('button', { name: 'Restore' }).click()
    await expect(posting(page, 0)).toBeHidden()
    await openTab(page, 'All')
    await expect(posting(page, 0)).toBeVisible()
    await proof.screen('restored')
  })

  await test.step('profile: another one lists only what it matches', async () => {
    const all = await proof.stored('all-postings', '/api/jobs?size=100')
    const some = await proof.stored('ten-words', '/api/jobs?profile_id=2&size=100')
    expect(some.total).toBeGreaterThan(0)
    expect(some.total).toBeLessThan(all.total)
    await page.getByRole('combobox', { name: 'Profile' }).selectOption({ label: 'Ten words' })
    await expect(page).toHaveURL(/profile=2/)
    await expect(page.getByRole('list', { name: 'Postings' }).getByRole('listitem')).toHaveCount(some.total)
    await proof.screen('filtered')
  })
})
