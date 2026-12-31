import { expect, openTab, test } from '../harness.mts'

test('filter-source', async ({ page, proof }) => {
  const source = page.getByRole('combobox', { name: 'Source' })
  const rows = page.getByRole('list', { name: 'Postings' }).getByRole('listitem')

  await test.step('two sources: the one of the seed, and the one that is synced', async () => {
    await page.goto('/')
    await expect(source.getByRole('option')).toHaveText(['All sources', 'We Work Remotely (20)'])
    await page.getByRole('button', { name: 'Check sources' }).click()
    await expect(source.getByRole('option')).toHaveText([
      'All sources',
      'Get on Board (3)',
      'We Work Remotely (20)',
    ])
    await expect(rows).toHaveCount(23)
    await proof.screen('all-sources')
  })

  await test.step('choosing one lists only its postings', async () => {
    await source.selectOption('getonboard')
    await expect(page).toHaveURL(/source=getonboard/)
    await expect(rows).toHaveCount(3)
    for (const row of await rows.all()) await expect(row).toContainText('Synced Example')
    await proof.screen('get-on-board')
  })

  await test.step('it stays when dismissing, and the next one is of the same source', async () => {
    await rows.first().getByRole('link').click()
    await expect(page.getByRole('article')).toContainText('Synced Example')
    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(rows).toHaveCount(2)
    await expect(page.getByRole('article')).toContainText('Synced Example')
    await expect(page).toHaveURL(/source=getonboard/)
    await expect(source.getByRole('option', { name: 'Get on Board (2)' })).toBeAttached()
    await proof.screen('next-of-the-same')
  })

  await test.step('it stays in the other tabs and after a reload', async () => {
    await openTab(page, 'Dismissed')
    await expect(rows).toHaveCount(1)
    await page.reload()
    await expect(rows).toHaveCount(1)
    await expect(source).toHaveValue('getonboard')
  })

  await test.step('a source with nothing says so, and leads to the rest', async () => {
    await source.selectOption('')
    await openTab(page, 'All')
    await page.goto('/?source=ashby')
    await expect(page.getByText('Nothing from Ashby in this list.')).toBeVisible()
    await proof.screen('nothing')
    await page.getByRole('link', { name: 'Show all sources' }).click()
    await expect(rows).toHaveCount(22)
  })

  await test.step('the list at every width', async () => {
    await page.goto('/jobs/1')
    for (const [width, height] of [[1366, 768], [1600, 900], [1920, 1080]] as const) {
      await page.setViewportSize({ width, height })
      await expect(page.getByRole('article')).toBeVisible()
      const cut = await page
        .getByRole('navigation', { name: 'Status' })
        .evaluate((tabs) => tabs.scrollWidth - tabs.clientWidth)
      expect(cut, `tabs at ${width}`).toBe(0)
      await proof.screen(`at-${width}`)
    }
  })
})
